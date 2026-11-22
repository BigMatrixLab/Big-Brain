# Crops the transparent margin off the Big-Matrix logos in assets/images and
# writes web-sized copies (720px wide) to apps/web/public/brand.
# Run from the repo root: powershell -File tools/brand/export-logos.ps1
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class LogoExport {
  public static void Run(string src, string dest, int width) {
    using (var bmp = new Bitmap(src)) {
      var rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
      var data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      var bytes = new byte[data.Stride * bmp.Height];
      Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
      bmp.UnlockBits(data);
      int minX = bmp.Width, minY = bmp.Height, maxX = -1, maxY = -1;
      for (int y = 0; y < bmp.Height; y++)
        for (int x = 0; x < bmp.Width; x++)
          if (bytes[y * data.Stride + x * 4 + 3] > 8) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
      var crop = new Rectangle(minX, minY, maxX - minX + 1, maxY - minY + 1);
      int height = (int)Math.Round(crop.Height * (double)width / crop.Width);
      using (var outBmp = new Bitmap(width, height, PixelFormat.Format32bppArgb))
      using (var g = Graphics.FromImage(outBmp)) {
        g.Clear(Color.Transparent);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.SmoothingMode = SmoothingMode.HighQuality;
        g.CompositingQuality = CompositingQuality.HighQuality;
        g.DrawImage(bmp, new Rectangle(0, 0, width, height), crop, GraphicsUnit.Pixel);
        outBmp.Save(dest, ImageFormat.Png);
      }
      Console.WriteLine(dest + " " + width + "x" + height + " (crop " + crop + ")");
    }
  }
}
"@
$root = Resolve-Path "$PSScriptRoot/../.."
$out = Join-Path $root "apps/web/public/brand"
[LogoExport]::Run((Join-Path $root "assets/images/bm-new-logo.png"), (Join-Path $out "big-matrix-solutions.png"), 720)
[LogoExport]::Run((Join-Path $root "assets/images/Lab Logo with Text.png"), (Join-Path $out "big-matrix-lab.png"), 720)
