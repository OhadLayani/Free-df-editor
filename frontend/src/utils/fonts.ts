import { StandardFonts } from 'pdf-lib'

export interface FontVariants {
  normal: StandardFonts
  bold: StandardFonts
  italic: StandardFonts
  boldItalic: StandardFonts
}

// Map UI-facing font family names to the closest matching pdf-lib standard font
// (pdf-lib only ships Helvetica, Times-Roman and Courier families natively).
export const FONT_FAMILIES: Record<string, FontVariants> = {
  'Helvetica': {
    normal: StandardFonts.Helvetica, bold: StandardFonts.HelveticaBold,
    italic: StandardFonts.HelveticaOblique, boldItalic: StandardFonts.HelveticaBoldOblique,
  },
  'Arial': {
    normal: StandardFonts.Helvetica, bold: StandardFonts.HelveticaBold,
    italic: StandardFonts.HelveticaOblique, boldItalic: StandardFonts.HelveticaBoldOblique,
  },
  'Verdana': {
    normal: StandardFonts.Helvetica, bold: StandardFonts.HelveticaBold,
    italic: StandardFonts.HelveticaOblique, boldItalic: StandardFonts.HelveticaBoldOblique,
  },
  'Times New Roman': {
    normal: StandardFonts.TimesRoman, bold: StandardFonts.TimesRomanBold,
    italic: StandardFonts.TimesRomanItalic, boldItalic: StandardFonts.TimesRomanBoldItalic,
  },
  'Georgia': {
    normal: StandardFonts.TimesRoman, bold: StandardFonts.TimesRomanBold,
    italic: StandardFonts.TimesRomanItalic, boldItalic: StandardFonts.TimesRomanBoldItalic,
  },
  'Courier New': {
    normal: StandardFonts.Courier, bold: StandardFonts.CourierBold,
    italic: StandardFonts.CourierOblique, boldItalic: StandardFonts.CourierBoldOblique,
  },
}

export const FONT_NAMES = Object.keys(FONT_FAMILIES)

export function fontVariantsFor(family?: string): FontVariants {
  return FONT_FAMILIES[family ?? ''] ?? FONT_FAMILIES['Helvetica']
}

export function standardFontFor(family: string | undefined, bold?: boolean, italic?: boolean): StandardFonts {
  const v = fontVariantsFor(family)
  if (bold && italic) return v.boldItalic
  if (bold) return v.bold
  if (italic) return v.italic
  return v.normal
}
