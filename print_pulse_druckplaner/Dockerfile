FROM node:22-alpine AS scanner
WORKDIR /scanner
RUN npm pack @zxing/library@0.21.3 --silent && tar -xzf zxing-library-0.21.3.tgz package/umd/index.min.js package/LICENSE

FROM ghcr.io/home-assistant/base:latest
RUN apk add --no-cache python3 tzdata py3-reportlab py3-pillow font-dejavu poppler-utils
WORKDIR /opt/print-pulse
COPY app.py ./app.py
COPY lager_transfer.py ./lager_transfer.py
COPY components.py ./components.py
COPY local_orders.py ./local_orders.py
COPY local_order_pdf.py ./local_order_pdf.py
COPY safety.py ./safety.py
COPY economics.py ./economics.py
COPY cost_v2.py ./cost_v2.py
COPY filament_planner.py ./filament_planner.py
COPY filament_purchases.py ./filament_purchases.py
COPY filament_stats.py ./filament_stats.py
COPY bambu_history.py ./bambu_history.py
COPY master_insights.py ./master_insights.py
COPY farm_stats.py ./farm_stats.py
COPY power_monitor.py ./power_monitor.py
COPY tablet_monitor.py ./tablet_monitor.py
COPY tablet_history.py ./tablet_history.py
COPY tablet_printer_detail.py ./tablet_printer_detail.py
COPY web ./web
COPY --from=scanner /scanner/package/umd/index.min.js ./web/zxing-local.js
COPY --from=scanner /scanner/package/LICENSE ./ZXING-LICENSE
COPY CHANGELOG.md ./CHANGELOG.md
RUN mkdir -p /data && chmod 700 /data
ARG BUILD_VERSION
ARG BUILD_ARCH
LABEL io.hass.version="${BUILD_VERSION}" \
      io.hass.type="app" \
      io.hass.arch="${BUILD_ARCH}"
ENV PP_VERSION=${BUILD_VERSION}
# S6 requires with-contenv to load SUPERVISOR_TOKEN into the app process.
CMD ["/command/with-contenv", "python3", "-u", "/opt/print-pulse/app.py"]
