import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportPage, reportLetterhead } from "./report-page";
import { reportPageRule } from "./report-styles";

describe("report page", () => {
  it("prints on the entity's letterhead, or a neutral header for both entities", () => {
    expect(reportLetterhead("lab").legalName).toBe("Big-Matrix R&D Lab");
    expect(reportLetterhead("solutions").legalName).toBe("Big-Matrix Solutions");
    expect(reportLetterhead(null).tagline).toBe("Big-Matrix Solutions and Big-Matrix R&D Lab");
  });

  it("renders the header, title, meta lines, body and footer", () => {
    const html = renderToStaticMarkup(
      <ReportPage entityId="lab" title="HealthTech" meta={["Exported Sat 21 Nov 2026"]} orientation="landscape">
        <p>Body</p>
      </ReportPage>,
    );
    expect(html).toContain("bbrep bbrep--landscape");
    expect(html).toContain("Big-Matrix R&amp;D Lab");
    expect(html).toContain("<h1 class=\"bbrep-title\">HealthTech</h1>");
    expect(html).toContain("Exported Sat 21 Nov 2026");
    expect(html).toContain("<p>Body</p>");
    expect(html).toContain("Exported from Big Brain");
  });

  it("sets the A4 page in either orientation", () => {
    expect(reportPageRule("portrait")).toBe("@page { size: A4 portrait; margin: 12mm; }");
    expect(reportPageRule("landscape")).toContain("A4 landscape");
  });
});
