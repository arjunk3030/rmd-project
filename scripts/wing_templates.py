"""Print the finished contours from the built BatSim at actual size."""
import json
import math
import re
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas


def build():
    outputs = Path(__file__).resolve().parents[1] / "outputs"
    viewer = (outputs / "working_mockup_3d.html").read_text()
    meta = json.loads(re.search(r",META=(.*),DIMS=", viewer).group(1))
    pdf = Canvas(str(outputs / "wings/bat-wing-cut-templates.pdf"), pagesize=letter)
    pdf.setTitle("BatSim | Full-size wing cutting templates")
    width, height = (n / mm for n in letter)

    for cloth in (False, True):
        for left in (False, True):
            pdf.saveState()
            pdf.scale(mm, mm)

            def label(x, y, words, size=9, bold=False, center=False):
                pdf.setFillColor(HexColor("#172733"))
                pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size / mm)
                draw = pdf.drawCentredString if center else pdf.drawString
                draw(x, height - y, words)

            material = "Cloth" if cloth else "Cardboard"
            side = "Left" if left else "Right"
            label(13, 15, f"{side} wing  /  {material}", 18, True)
            label(13, 23, "Print at 100% (Actual Size). Measure the square before cutting.")
            label(13, 30, "Cut one of each piece. Both sides have their own page.")
            pdf.setLineWidth(.25)
            pdf.rect(width - 36, height - 34, 25, 25)
            label(width - 23.5, 23, "25 mm", 9, center=True)

            if cloth:
                instructions = ("Cut the outer solid line. Fold the 5 mm allowance to the dashed finished edge.",
                                "Transfer the rib lines and leading-edge lash points to the cloth.")
            else:
                instructions = ("Cut on the solid line using 1.5 mm cardboard. Keep the cut edge inside the line.",
                                "Use the pivot crosses to register the paper template on the linkage.")
            label(13, 40, instructions[0])
            label(13, 46, instructions[1])

            for i, panel in enumerate(meta["rear_wings" if cloth else "cloth_wings"]):
                y = 171 if i else 64
                origin = 20 if i else 39
                name = "Outer" if i else "Inner"
                start = "Elbow" if i else ("B" if cloth else "Shoulder")
                end = "Spar tip" if i else "Elbow"
                reach = 150 if i else (math.hypot(125-11.962, 28.566) if cloth else 125)
                label(13, y - 10, f"{name}   /   {start} to {end.lower()}", 11, True)

                def point(u, v):
                    x = origin + u
                    return (width - x if left else x, height - y - v)

                outline = pdf.beginPath()
                outline.moveTo(*point(*panel["outline"][0]))
                for vertex in panel["outline"][1:]:
                    outline.lineTo(*point(*vertex))
                outline.close()
                pdf.setLineJoin(1)
                if cloth:
                    # Two concentric strokes make a true rounded 5 mm offset.
                    for color, thickness in [("black", 10.3), ("white", 9.7)]:
                        pdf.setStrokeColor(color)
                        pdf.setFillColor(color)
                        pdf.setLineWidth(thickness)
                        pdf.drawPath(outline, stroke=1, fill=1)
                    pdf.setDash(1.4, 1)
                pdf.setStrokeColor("black")
                pdf.setLineWidth(.3)
                pdf.drawPath(outline)
                pdf.setDash()
                for u, ref in [(0,start), (reach,end)]:
                    x, z = point(u, 0)
                    pdf.line(x-1.2,z,x+1.2,z)
                    pdf.line(x,z-1.2,x,z+1.2)
                    label(x, y-(6 if cloth else 3), ref, 7, center=True)

                if cloth:
                    pdf.setStrokeColor(HexColor("#536878"))
                    pdf.setLineWidth(.35)
                    for a,b in panel["lines"]:
                        pdf.line(*point(*a), *point(*b))
                    for u in (38, 127 if i else 91):
                        pdf.circle(*point(u, 0), 1.1)
                    rods = [str(round(math.dist(a,b))) for a,b in panel["lines"]]
                    label(13, y+(84 if i else 90),
                          f"Leading rod {126 if i else 69} mm   |   Fan ribs, root to tip: " +
                          " / ".join(rods) + " mm", 8)
            label(13, 261, "Mount on the rear edge of each link. Lash at the circles and enclose rod tips."
                  if cloth else "Glue each sheet to the front face of its own link. Allow 0.35 mm for adhesive.")
            label(13, 268, "Use 1.5 mm carbon rods. Keep the fabric and hems clear of the elbow."
                  if cloth else "Keep the elbow free to turn. The crosses mark pivots on the linkage.")
            pdf.restoreState()
            pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    build()
