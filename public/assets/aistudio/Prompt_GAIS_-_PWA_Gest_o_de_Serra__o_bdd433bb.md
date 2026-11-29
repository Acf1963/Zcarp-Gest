Act as a Senior Full-Stack & PWA Engineer. Build a complete, functional, installable Progressive Web App (PWA) for Sawmill Management ("Gestão de Serração") using two attached references:
1. My Excel workbook (.xlsx) — defines the exact data model, sheets, columns, and calculation logic.
2. The UI screens/frames generated in Stitch (attached images) — defines the visual layout, wood-grain aesthetic, navigation structure, and component hierarchy.

1. Visual & UI Implementation (Matching the Stitch Frames):
- Replicate the layout, color palette, navigation sidebar, KPI cards, data tables, and subtle natural wood-grain background shown in the attached Stitch UI screens.
- Use high-contrast off-white surfaces (#FAF8F5) over the wood-grain background so numeric columns, cubic meters (m³), and dual-currency figures remain crisp and readable across desktop (Windows, Linux, macOS) and Android screens.

2. Excel Workbook Analysis & Calculation Logic:
- Inspect every sheet, column, formula, wood species, dimension, cubic volume (m³) calculation, log intake, cutting/sawing yield, waste/sawdust, stock balance, sales, and financial fields in the attached .xlsx file.
- Mirror and preserve all calculation rules inside the application.
- Begin your response with a brief summary of the sheets, formulas, and data entities detected in the attached .xlsx file before outputting the code.

3. Dual Currency Support (Angolan Kwanza AOA & US Dollar USD):
- Set Angolan Kwanza (AOA / Kz) as the primary currency and display the US Dollar (USD / $) counter-value alongside/below primary financial values and inside summary KPIs and tables.
- Include a persistent, editable Exchange Rate setting ("1 USD = [X] Kz") in the top header bar (defaulting to the exchange rate found in the Excel file, if present, or a configurable value saved locally) that dynamically recalculates all USD counter-values across the app, exports, and reports.

4. Cross-Platform PWA & Offline-First Sync (Local + Cloud):
- Configure a valid Web App Manifest and Service Worker so the PWA can be installed natively on Windows, Linux, macOS, and Android and work 100% offline.
- Use IndexedDB (e.g., Dexie) for local offline storage.
- Implement a cloud synchronization layer (e.g., Supabase or Firebase) with automatic sync when back online, duplicate prevention, and a live header status badge (Online / Offline / Syncing).

5. XLSX Import, XLSX Export & PDF Export:
- Import XLSX: Parse uploaded .xlsx files (via SheetJS / xlsx), validate and map sheets/columns without duplicating existing records, and save to local + cloud storage.
- Export XLSX: Export updated or filtered records back to a well-structured .xlsx file preserving AOA, USD counter-values, exchange rate metadata, and m³ totals.
- Export PDF: Generate formatted .pdf reports (via jsPDF + jsPDF-AutoTable) with sawmill header, issue date, applied USD/AOA exchange rate, summary totals (m³, AOA, and USD), and clean tables.

Include clear step-by-step instructions for adding the cloud database keys and installing the PWA on Windows, Linux, macOS, and Android.