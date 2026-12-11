'use strict';
/* Shared, touch-friendly backdrop dismissal for native <dialog> windows.
   No order, inventory or Etsy action is run when a window is dismissed. */
(() => {
  const dialogsWithEdits = new Set([
    'settings', 'local-order-dialog', 'quantity', 'filament-editor',
    'components-editor', 'master-editor', 'printer-config-dialog'
  ]);
  const stateByDialog = new WeakMap();

  const outside = (event, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom;
  };

  const saving = dialog => (
    (dialog.id === 'local-order-dialog' && typeof localSaving !== 'undefined' && localSaving) ||
    (['filament-editor', 'filament-rolls'].includes(dialog.id) && typeof filamentBusy !== 'undefined' && filamentBusy) ||
    (dialog.id === 'printer-config-dialog' && typeof printerConfigBusy !== 'undefined' && printerConfigBusy) ||
    (dialog.id === 'master-editor' && typeof masterBusy !== 'undefined' && masterBusy) ||
    (['quantity', 'components-editor', 'order-details'].includes(dialog.id) && typeof busy !== 'undefined' && busy)
  );

  function closeDialog(dialog) {
    if (!dialog?.open) return false;
    if (dialog.id === 'filament-quick-dialog' && dialog.dataset.quickBusy === 'true') return false;
    if (dialog.id === 'invoice-import-dialog') {
      if (dialog.dataset.invoiceBusy === 'true') return false;
      if (dialog.dataset.invoiceDirty === 'true' && !window.confirm('Ungespeicherte Änderungen verwerfen? Die Original-PDF bleibt erhalten.')) return false;
      dialog.close();return true;
    }
    if (saving(dialog)) return false;
    const state = stateByDialog.get(dialog);
    if (dialogsWithEdits.has(dialog.id) && state?.dirty &&
        !window.confirm('Du hast Änderungen vorgenommen, die noch nicht gespeichert sind. Fenster trotzdem schließen und Änderungen verwerfen?')) {
      return false;
    }
    dialog.close();
    return true;
  }
  window.closeDruckplanerDialog = closeDialog;
  window.markDruckplanerDialogSaved = id => {
    const state = stateByDialog.get(document.getElementById(id));
    if (state) state.dirty = false;
  };

  for (const dialog of document.querySelectorAll('dialog')) {
    const state = {dirty: false, backdropStart: false};
    stateByDialog.set(dialog, state);

    // Opening a fresh dialog begins a fresh edit session. Successful saves
    // can still close programmatically without a discard confirmation.
    new MutationObserver(() => {
      state.dirty = false;
      state.backdropStart = false;
    }).observe(dialog, {attributes: true, attributeFilter: ['open']});

    const markEdited = event => {
      if (!dialogsWithEdits.has(dialog.id)) return;
      const field = event.target;
      if (!field.matches?.('input,textarea,select,[contenteditable]')) return;
      if (field.matches('input[type="hidden"],input[type="submit"],input[type="button"]')) return;
      // Choosing a printer/profile or source type only changes what is viewed.
      if (dialog.id === 'master-editor' &&
          ['master-printer', 'master-variant', 'master-source-type'].includes(field.id)) return;
      state.dirty = true;
    };
    dialog.addEventListener('input', markEdited);
    dialog.addEventListener('change', markEdited);
    dialog.addEventListener('click', event => {
      if (dialogsWithEdits.has(dialog.id) &&
          event.target.closest?.('#local-add-line,[data-local-remove],[data-local-choose],#master-add,[data-master-remove],[data-master-pick]')) {
        state.dirty = true;
      }
    });

    // Prevent the browser's native Escape dismissal bypassing the dirty guard.
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeDialog(dialog);
    });
  }

  // Browsers differ in how they retarget events on dialog::backdrop.
  // Capture pointer gestures at document level and check the top modal's
  // actual geometry, regardless of whether the event target is dialog/html.
  const topModal = () => [...document.querySelectorAll('dialog[open]')]
    .reverse().find(dialog => dialog.matches(':modal'));
  let backdropPress = null;
  document.addEventListener('pointerdown', event => {
    const dialog = topModal();
    // A colour picker can occupy space outside the dialog rectangle.
    // Interacting with it must never dismiss or discard the master editor.
    if (dialog?.id === 'master-editor' && !document.getElementById('master-filament-picker-overlay')?.hidden) {
      backdropPress = null;
      return;
    }
    backdropPress = dialog && outside(event, dialog)
      ? {dialog, pointerId: event.pointerId} : null;
  }, true);
  document.addEventListener('pointerup', event => {
    const press = backdropPress;
    backdropPress = null;
    if (!press || press.pointerId !== event.pointerId) return;
    if (press.dialog.open && topModal() === press.dialog && outside(event, press.dialog)) {
      event.preventDefault();
      closeDialog(press.dialog);
    }
  }, true);
  document.addEventListener('pointercancel', () => { backdropPress = null; }, true);

  // Existing X and Abbrechen buttons use data-close. Capture before their
  // legacy direct .close() handlers to apply the same unsaved-edit protection.
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-close]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    closeDialog(document.getElementById(button.dataset.close));
  }, true);
})();
