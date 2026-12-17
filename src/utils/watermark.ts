import jsPDF from 'jspdf';

export const WATERMARK_TEXT =
  'OCI DB Deployment Model & Pricing v2.4 Developed by Neeraj Jain, Oracle';
export const WATERMARK_LINE_1 = 'OCI DB Deployment Model & Pricing v2.4';
export const WATERMARK_LINE_2 = 'Developed by Neeraj Jain, Oracle';
export const ARTIFACT_PROTECTION_SECRET =
  'OCI-DB-Model-Pricing-v2.4::Neeraj-Jain::Oracle';

/**
 * Creates a PDF document locked against editing / watermark removal while
 * allowing password-free opening, viewing, copying, and printing.
 */
export function createProtectedPdf(): jsPDF {
  const doc = new jsPDF({
    encryption: {
      userPassword: '',
      ownerPassword: ARTIFACT_PROTECTION_SECRET,
      userPermissions: ['print', 'copy'],
    },
  });

  doc.setProperties({
    title: WATERMARK_LINE_1,
    subject: WATERMARK_TEXT,
    author: 'Neeraj Jain, Oracle',
    creator: WATERMARK_TEXT,
    keywords: 'OCI, Oracle, Exadata, Autonomous Database, Pricing, Watermark',
  });

  return doc;
}

/**
 * Stamps a non-removable diagonal translucent watermark and bottom attribution
 * footer directly into the PDF content stream on every page.
 */
export function applyPdfWatermark(doc: jsPDF): void {
  const pdf = doc as jsPDF & {
    saveGraphicsState?: () => void;
    restoreGraphicsState?: () => void;
    setGState?: (gState: unknown) => void;
    GState?: new (params: { opacity: number }) => unknown;
  };
  const totalPages =
    typeof doc.internal.getNumberOfPages === 'function'
      ? doc.internal.getNumberOfPages()
      : Math.max(1, doc.internal.pages.length - 1);

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // 1. Diagonal translucent watermark tiled cleanly across the page
    pdf.saveGraphicsState?.();
    try {
      if (pdf.GState && pdf.setGState) {
        pdf.setGState(new pdf.GState({ opacity: 0.13 }));
      }
    } catch {
      // Fallback uses light neutral color if GState is unavailable
    }

    doc.setTextColor(71, 85, 105);
    const yPositions = [pageHeight * 0.3, pageHeight * 0.56, pageHeight * 0.82];

    yPositions.forEach((yPos) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.text(WATERMARK_LINE_1, pageWidth / 2, yPos, {
        align: 'center',
        angle: 32,
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.text(WATERMARK_LINE_2, pageWidth / 2 + 4, yPos + 7, {
        align: 'center',
        angle: 32,
      });
    });

    pdf.restoreGraphicsState?.();

    // 2. Crisp horizontal footer watermark + page numbering on every page
    pdf.saveGraphicsState?.();
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(14, pageHeight - 13, pageWidth - 14, pageHeight - 13);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(WATERMARK_TEXT, 14, pageHeight - 8);
    doc.text(`Page ${page} of ${totalPages}`, pageWidth - 14, pageHeight - 8, {
      align: 'right',
    });
    pdf.restoreGraphicsState?.();
  }
}
