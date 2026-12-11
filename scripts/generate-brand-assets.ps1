$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

$assetsDirectory = Join-Path (Split-Path -Parent $PSScriptRoot) "assets"
$generator = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;

public static class DpayBrandAssetGenerator
{
    private static readonly Color Green = ColorTranslator.FromHtml("#156F4B");
    private static readonly Color Ink = ColorTranslator.FromHtml("#13221B");
    private static readonly Color Canvas = ColorTranslator.FromHtml("#F6F9F7");

    public static void Generate(string directory)
    {
        Directory.CreateDirectory(directory);
        using (Bitmap logo = CreateWordmark())
        {
            logo.Save(Path.Combine(directory, "dpay-logo.png"), ImageFormat.Png);
        }

        using (Bitmap appIcon = CreateAppIcon(512))
        {
            appIcon.Save(Path.Combine(directory, "dpay-icon.png"), ImageFormat.Png);
            SaveIco(Path.Combine(directory, "dpay.ico"), appIcon);
        }
    }

    private static Bitmap CreateWordmark()
    {
        Bitmap bitmap = new Bitmap(1000, 300, PixelFormat.Format32bppArgb);
        using (Graphics graphics = Graphics.FromImage(bitmap))
        using (Font wordmarkFont = new Font("Segoe UI", 188, FontStyle.Bold, GraphicsUnit.Pixel))
        using (Brush wordmarkBrush = new SolidBrush(Ink))
        using (StringFormat format = new StringFormat())
        {
            graphics.Clear(Color.Transparent);
            Configure(graphics);
            DrawBrandMark(graphics, new Rectangle(24, 28, 244, 244));
            format.Alignment = StringAlignment.Near;
            format.LineAlignment = StringAlignment.Center;
            graphics.DrawString("Pay", wordmarkFont, wordmarkBrush, new RectangleF(306, 30, 670, 240), format);
        }
        return bitmap;
    }

    private static Bitmap CreateAppIcon(int size)
    {
        Bitmap bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb);
        using (Graphics graphics = Graphics.FromImage(bitmap))
        using (Brush background = new SolidBrush(Canvas))
        {
            graphics.Clear(Color.Transparent);
            Configure(graphics);
            graphics.FillRectangle(background, 0, 0, size, size);
            DrawBrandMark(graphics, new Rectangle(0, 0, size, size));
        }
        return bitmap;
    }

    private static void DrawBrandMark(Graphics graphics, Rectangle bounds)
    {
        using (Brush green = new SolidBrush(Green))
        using (Brush letter = new SolidBrush(Color.White))
        using (Font letterFont = new Font("Segoe UI", bounds.Width * 0.69f, FontStyle.Bold, GraphicsUnit.Pixel))
        using (StringFormat format = new StringFormat())
        {
            float inset = bounds.Width * 0.075f;
            graphics.FillEllipse(
                green,
                bounds.X + inset,
                bounds.Y + inset,
                bounds.Width - inset * 2,
                bounds.Height - inset * 2);
            format.Alignment = StringAlignment.Center;
            format.LineAlignment = StringAlignment.Center;
            graphics.DrawString(
                "d",
                letterFont,
                letter,
                new RectangleF(bounds.X, bounds.Y - bounds.Height * 0.025f, bounds.Width, bounds.Height),
                format);
        }
    }

    private static void Configure(Graphics graphics)
    {
        graphics.SmoothingMode = SmoothingMode.HighQuality;
        graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
        graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
        graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
    }

    private static void SaveIco(string filePath, Bitmap source)
    {
        int[] sizes = new int[] { 256, 128, 64, 48, 32, 16 };
        List<byte[]> images = new List<byte[]>();

        foreach (int size in sizes)
        {
            using (Bitmap resized = new Bitmap(size, size, PixelFormat.Format32bppArgb))
            using (Graphics graphics = Graphics.FromImage(resized))
            using (MemoryStream imageStream = new MemoryStream())
            {
                Configure(graphics);
                graphics.DrawImage(source, new Rectangle(0, 0, size, size));
                resized.Save(imageStream, ImageFormat.Png);
                images.Add(imageStream.ToArray());
            }
        }

        using (FileStream stream = File.Create(filePath))
        using (BinaryWriter writer = new BinaryWriter(stream))
        {
            writer.Write((ushort)0);
            writer.Write((ushort)1);
            writer.Write((ushort)sizes.Length);

            int offset = 6 + 16 * sizes.Length;
            for (int index = 0; index < sizes.Length; index++)
            {
                int size = sizes[index];
                byte dimension = size == 256 ? (byte)0 : (byte)size;
                writer.Write(dimension);
                writer.Write(dimension);
                writer.Write((byte)0);
                writer.Write((byte)0);
                writer.Write((ushort)1);
                writer.Write((ushort)32);
                writer.Write((uint)images[index].Length);
                writer.Write((uint)offset);
                offset += images[index].Length;
            }

            foreach (byte[] image in images)
            {
                writer.Write(image);
            }
        }
    }
}
"@

Add-Type -TypeDefinition $generator -ReferencedAssemblies "System.Drawing.dll"
[DpayBrandAssetGenerator]::Generate($assetsDirectory)
Write-Output "Generated assets in $assetsDirectory"
