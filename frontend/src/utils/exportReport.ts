export interface ExportColumn<T> {
  header: string;
  align?: "left" | "right" | "center";
  width?: number;
  type?: "string" | "number";
  value: (row: T) => string | number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, " ").trim();
  return (cleaned || "Sheet1").slice(0, 31);
}

export function exportExcelXml<T>(options: {
  filename: string;
  sheetName: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn<T>[];
  rows: T[];
}): void {
  const { filename, sheetName, title, subtitle, columns, rows } = options;
  const safeSheet = escapeXml(sanitizeSheetName(sheetName));
  const mergeAcross = Math.max(0, columns.length - 1);

  const colDefs = columns
    .map((c) => `<Column ss:AutoFitWidth="0" ss:Width="${c.width ?? 95}"/>`)
    .join("");

  const headerCells = columns
    .map(
      (c) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(
          c.header
        )}</Data></Cell>`
    )
    .join("");

  const dataRows = rows
    .map((row, rowIdx) => {
      const cells = columns
        .map((col) => {
          const raw = col.value(row);
          const isNum =
            col.type === "number" &&
            typeof raw === "number" &&
            Number.isFinite(raw);
          const styleId =
            rowIdx % 2 === 1
              ? isNum
                ? "CellNumAlt"
                : "CellTextAlt"
              : isNum
              ? "CellNum"
              : "CellText";
          const dataType = isNum ? "Number" : "String";
          const val = isNum ? String(raw) : escapeXml(String(raw ?? ""));
          return `<Cell ss:StyleID="${styleId}"><Data ss:Type="${dataType}">${val}</Data></Cell>`;
        })
        .join("");
      return `<Row ss:Height="20">${cells}</Row>`;
    })
    .join("");

  const subtitleRow = subtitle
    ? `<Row ss:Height="18"><Cell ss:MergeAcross="${mergeAcross}" ss:StyleID="Subtitle"><Data ss:Type="String">${escapeXml(
        subtitle
      )}</Data></Cell></Row>`
    : "";

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#111528"/>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#0B1640"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="Subtitle">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#5A6178"/>
   <Alignment ss:Vertical="Center"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#0B1640" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D0D5E4"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#23326B"/>
   </Borders>
  </Style>
  <Style ss:ID="CellText">
   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
   </Borders>
  </Style>
  <Style ss:ID="CellTextAlt">
   <Interior ss:Color="#F7F8FC" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Left" ss:Vertical="Center"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
   </Borders>
  </Style>
  <Style ss:ID="CellNum">
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <NumberFormat ss:Format="#,##0.##"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
   </Borders>
  </Style>
  <Style ss:ID="CellNumAlt">
   <Interior ss:Color="#F7F8FC" ss:Pattern="Solid"/>
   <Alignment ss:Horizontal="Right" ss:Vertical="Center"/>
   <NumberFormat ss:Format="#,##0.##"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#E4E7F0"/>
   </Borders>
  </Style>
 </Styles>
 <Worksheet ss:Name="${safeSheet}">
  <Table>
   ${colDefs}
   <Row ss:Height="24">
    <Cell ss:MergeAcross="${mergeAcross}" ss:StyleID="Title"><Data ss:Type="String">${escapeXml(
      title
    )}</Data></Cell>
   </Row>
   ${subtitleRow}
   <Row ss:Height="24">${headerCells}</Row>
   ${dataRows}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob(["\uFEFF" + xml], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".xls") ? filename : `${filename}.xls`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPdfPrint<T>(options: {
  title: string;
  subtitle?: string;
  columns: ExportColumn<T>[];
  rows: T[];
}): void {
  const { title, subtitle, columns, rows } = options;

  const ths = columns
    .map((c) => {
      const align = c.align ?? (c.type === "number" ? "right" : "left");
      return `<th style="text-align:${align}">${escapeHtml(c.header)}</th>`;
    })
    .join("");

  const trs = rows
    .map((row) => {
      const tds = columns
        .map((col) => {
          const raw = col.value(row);
          const align = col.align ?? (col.type === "number" ? "right" : "left");
          const display =
            col.type === "number" && typeof raw === "number"
              ? Number.isInteger(raw)
                ? String(raw)
                : raw.toFixed(2)
              : String(raw ?? "");
          return `<td style="text-align:${align}">${escapeHtml(display)}</td>`;
        })
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Segoe UI", Arial, sans-serif;
    color: #111528;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .header { margin-bottom: 10px; }
  .title { font-size: 16px; font-weight: 700; color: #0B1640; margin: 0 0 3px 0; }
  .subtitle { font-size: 11px; color: #5A6178; margin: 0; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th {
    background: #0B1640;
    color: #FFFFFF;
    font-weight: 600;
    padding: 6px 5px;
    border: 1px solid #1C2B64;
    white-space: nowrap;
  }
  td {
    padding: 5px;
    border: 1px solid #DFE3EE;
    vertical-align: middle;
  }
  tbody tr:nth-child(even) td { background: #F7F8FC; }
</style>
</head>
<body>
  <div class="header">
    <h1 class="title">${escapeHtml(title)}</h1>
    ${subtitle ? `<p class="subtitle">${escapeHtml(subtitle)}</p>` : ""}
  </div>
  <table>
    <thead><tr>${ths}</tr></thead>
    <tbody>${trs}</tbody>
  </table>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    cleanup();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow;
  win.onafterprint = cleanup;
  setTimeout(() => {
    win.focus();
    win.print();
  }, 150);
}
