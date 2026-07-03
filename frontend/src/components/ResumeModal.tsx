import { useState, useEffect } from 'react'
import { PDFDocument, rgb, PageSizes, type PDFFont } from 'pdf-lib'
import { FONT_NAMES, fontVariantsFor } from '../utils/fonts'
import './Modal.css'
import './ResumeModal.css'

interface Props {
  onClose: () => void
  onCreated: (file: File) => void
}

type Template = 'modern' | 'classic' | 'minimal' | 'creative' | 'compact'

interface ExpEntry { id: string; role: string; company: string; dates: string; bullets: string }
interface EduEntry { id: string; school: string; degree: string; dates: string }

interface ResumeData {
  name: string; title: string
  email: string; phone: string; location: string; website: string
  summary: string; skills: string
  experience: ExpEntry[]; education: EduEntry[]
  accentHex: string
  fontFamily: string
}

const ACCENTS = ['#2563eb', '#0f766e', '#9d174d', '#334155', '#15803d', '#6d28d9', '#c2410c']
const PROFILE_KEY = 'pdfeditor.resumeProfile'

interface SavedProfile {
  template: Template; accentHex: string; fontFamily: string
  name: string; title: string; email: string; phone: string; location: string; website: string
  summary: string; skills: string; experience: ExpEntry[]; education: EduEntry[]
}

function uid() { return Math.random().toString(36).slice(2) }

function hexToRgb(hex: string) {
  const c = hex.replace('#', '')
  return rgb(parseInt(c.slice(0,2),16)/255, parseInt(c.slice(2,4),16)/255, parseInt(c.slice(4,6),16)/255)
}

function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    if (!para.trim()) { lines.push(''); continue }
    let line = ''
    for (const word of para.split(/\s+/)) {
      const test = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(test, size) > maxWidth && line) { lines.push(line); line = word }
      else line = test
    }
    if (line) lines.push(line)
  }
  return lines
}

// ── Modern: accent sidebar + main column ──────────────────────────────────────
async function generateModern(d: ResumeData): Promise<PDFDocument> {
  const doc  = await PDFDocument.create()
  const fv   = fontVariantsFor(d.fontFamily)
  const reg  = await doc.embedFont(fv.normal)
  const bold = await doc.embedFont(fv.bold)
  const [pw, ph] = PageSizes.A4
  const accent = hexToRgb(d.accentHex)
  const dark = rgb(0.16,0.18,0.22)
  const gray = rgb(0.45,0.47,0.52)
  const sidebarW = 195
  const margin = 32

  let page = doc.addPage([pw, ph])
  page.drawRectangle({ x: 0, y: 0, width: sidebarW, height: ph, color: accent })

  const sx = 26, sw = sidebarW - sx*2
  let sy = ph - 56
  for (const line of wrapText(bold, d.name || 'Your Name', 20, sw)) {
    page.drawText(line, { x: sx, y: sy, size: 20, font: bold, color: rgb(1,1,1) }); sy -= 24
  }
  sy -= 4
  for (const line of wrapText(reg, d.title || '', 11, sw)) {
    page.drawText(line, { x: sx, y: sy, size: 11, font: reg, color: rgb(0.92,0.94,1) }); sy -= 15
  }
  sy -= 22

  const sidebarSection = (heading: string, lines: string[], size = 9.5) => {
    if (!lines.length) return
    page.drawText(heading.toUpperCase(), { x: sx, y: sy, size: 10, font: bold, color: rgb(1,1,1) })
    sy -= 6
    page.drawRectangle({ x: sx, y: sy - 2, width: 24, height: 1.5, color: rgb(1,1,1) })
    sy -= 14
    for (const raw of lines) {
      if (!raw) continue
      for (const line of wrapText(reg, raw, size, sw)) {
        page.drawText(line, { x: sx, y: sy, size, font: reg, color: rgb(0.92,0.94,1) }); sy -= size + 4
      }
    }
    sy -= 14
  }

  sidebarSection('Contact', [d.email, d.phone, d.location, d.website].filter(Boolean) as string[])
  sidebarSection('Skills', d.skills.split(',').map(s => s.trim()).filter(Boolean).map(s => '• ' + s))

  const mx = sidebarW + 28, mw = pw - mx - margin
  let my = ph - 56

  const ensureRoom = (needed: number) => { if (my - needed < margin) { page = doc.addPage([pw, ph]); my = ph - 56 } }
  const heading = (text: string) => {
    ensureRoom(40)
    page.drawText(text.toUpperCase(), { x: mx, y: my, size: 13, font: bold, color: accent })
    my -= 6
    page.drawRectangle({ x: mx, y: my - 2, width: mw, height: 1.5, color: accent })
    my -= 18
  }

  if (d.summary.trim()) {
    heading('Profile')
    for (const line of wrapText(reg, d.summary, 10.5, mw)) { ensureRoom(16); page.drawText(line, { x: mx, y: my, size: 10.5, font: reg, color: dark }); my -= 15 }
    my -= 10
  }

  if (d.experience.some(e => e.role || e.company || e.bullets.trim())) {
    heading('Experience')
    for (const exp of d.experience) {
      if (!exp.role && !exp.company && !exp.bullets.trim()) continue
      ensureRoom(34)
      page.drawText(exp.role || '', { x: mx, y: my, size: 11.5, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(exp.dates || '', 9.5)
      page.drawText(exp.dates || '', { x: mx + mw - datesW, y: my + 1, size: 9.5, font: reg, color: gray })
      my -= 15
      page.drawText(exp.company || '', { x: mx, y: my, size: 10, font: reg, color: accent }); my -= 15
      for (const bullet of exp.bullets.split('\n').map(b => b.trim()).filter(Boolean)) {
        const lines = wrapText(reg, bullet, 10, mw - 14)
        for (let i = 0; i < lines.length; i++) {
          ensureRoom(14)
          if (i === 0) page.drawText('•', { x: mx, y: my, size: 10, font: reg, color: dark })
          page.drawText(lines[i], { x: mx + 12, y: my, size: 10, font: reg, color: dark }); my -= 13.5
        }
      }
      my -= 8
    }
  }

  if (d.education.some(e => e.school || e.degree)) {
    heading('Education')
    for (const edu of d.education) {
      if (!edu.school && !edu.degree) continue
      ensureRoom(30)
      page.drawText(edu.degree || '', { x: mx, y: my, size: 11, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(edu.dates || '', 9.5)
      page.drawText(edu.dates || '', { x: mx + mw - datesW, y: my + 1, size: 9.5, font: reg, color: gray })
      my -= 15
      page.drawText(edu.school || '', { x: mx, y: my, size: 10, font: reg, color: accent }); my -= 20
    }
  }

  return doc
}

// ── Classic: centered header, underlined section headings ─────────────────────
async function generateClassic(d: ResumeData): Promise<PDFDocument> {
  const doc  = await PDFDocument.create()
  const fv   = fontVariantsFor(d.fontFamily)
  const reg  = await doc.embedFont(fv.normal)
  const bold = await doc.embedFont(fv.bold)
  const ital = await doc.embedFont(fv.italic)
  const [pw, ph] = PageSizes.A4
  const accent = hexToRgb(d.accentHex)
  const dark = rgb(0.15,0.15,0.18)
  const gray = rgb(0.45,0.47,0.52)
  const margin = 54
  const mw = pw - margin * 2

  let page = doc.addPage([pw, ph])
  let y = ph - 60

  const nameSize = 26
  const nameW = bold.widthOfTextAtSize(d.name || 'Your Name', nameSize)
  page.drawText(d.name || 'Your Name', { x: (pw - nameW) / 2, y, size: nameSize, font: bold, color: dark })
  y -= 26

  if (d.title.trim()) {
    const tW = reg.widthOfTextAtSize(d.title, 12)
    page.drawText(d.title, { x: (pw - tW) / 2, y, size: 12, font: reg, color: accent })
    y -= 18
  }

  const contact = [d.email, d.phone, d.location, d.website].filter(Boolean).join('   |   ')
  if (contact) {
    const cW = reg.widthOfTextAtSize(contact, 9.5)
    page.drawText(contact, { x: (pw - cW) / 2, y, size: 9.5, font: reg, color: gray })
    y -= 14
  }

  y -= 8
  page.drawRectangle({ x: margin, y, width: mw, height: 1.5, color: accent })
  y -= 22

  const ensureRoom = (needed: number) => { if (y - needed < margin) { page = doc.addPage([pw, ph]); y = ph - 60 } }
  const heading = (text: string) => {
    ensureRoom(28)
    page.drawText(text.toUpperCase(), { x: margin, y, size: 12, font: bold, color: dark })
    y -= 4
    page.drawRectangle({ x: margin, y: y - 2, width: mw, height: 1, color: rgb(0.8,0.8,0.83) })
    y -= 16
  }

  if (d.summary.trim()) {
    heading('Summary')
    for (const line of wrapText(reg, d.summary, 10.5, mw)) { ensureRoom(16); page.drawText(line, { x: margin, y, size: 10.5, font: reg, color: dark }); y -= 15 }
    y -= 8
  }

  if (d.experience.some(e => e.role || e.company || e.bullets.trim())) {
    heading('Experience')
    for (const exp of d.experience) {
      if (!exp.role && !exp.company && !exp.bullets.trim()) continue
      ensureRoom(32)
      page.drawText(exp.role || '', { x: margin, y, size: 11.5, font: bold, color: dark })
      const datesW = ital.widthOfTextAtSize(exp.dates || '', 9.5)
      page.drawText(exp.dates || '', { x: margin + mw - datesW, y: y + 1, size: 9.5, font: ital, color: gray })
      y -= 15
      page.drawText(exp.company || '', { x: margin, y, size: 10, font: ital, color: gray }); y -= 15
      for (const bullet of exp.bullets.split('\n').map(b => b.trim()).filter(Boolean)) {
        const lines = wrapText(reg, bullet, 10, mw - 14)
        for (let i = 0; i < lines.length; i++) {
          ensureRoom(14)
          if (i === 0) page.drawText('•', { x: margin, y, size: 10, font: reg, color: dark })
          page.drawText(lines[i], { x: margin + 12, y, size: 10, font: reg, color: dark }); y -= 13.5
        }
      }
      y -= 8
    }
  }

  if (d.education.some(e => e.school || e.degree)) {
    heading('Education')
    for (const edu of d.education) {
      if (!edu.school && !edu.degree) continue
      ensureRoom(28)
      page.drawText(edu.degree || '', { x: margin, y, size: 11, font: bold, color: dark })
      const datesW = ital.widthOfTextAtSize(edu.dates || '', 9.5)
      page.drawText(edu.dates || '', { x: margin + mw - datesW, y: y + 1, size: 9.5, font: ital, color: gray })
      y -= 15
      page.drawText(edu.school || '', { x: margin, y, size: 10, font: ital, color: gray }); y -= 20
    }
  }

  if (d.skills.trim()) {
    heading('Skills')
    const skillsLine = d.skills.split(',').map(s => s.trim()).filter(Boolean).join('   •   ')
    for (const line of wrapText(reg, skillsLine, 10, mw)) { ensureRoom(16); page.drawText(line, { x: margin, y, size: 10, font: reg, color: dark }); y -= 15 }
  }

  return doc
}

// ── Minimal: lots of whitespace, accent-colored small headings ────────────────
async function generateMinimal(d: ResumeData): Promise<PDFDocument> {
  const doc  = await PDFDocument.create()
  const fv   = fontVariantsFor(d.fontFamily)
  const reg  = await doc.embedFont(fv.normal)
  const bold = await doc.embedFont(fv.bold)
  const [pw, ph] = PageSizes.A4
  const accent = hexToRgb(d.accentHex)
  const dark = rgb(0.13,0.13,0.16)
  const gray = rgb(0.5,0.52,0.56)
  const margin = 56
  const mw = pw - margin * 2

  let page = doc.addPage([pw, ph])
  let y = ph - 64

  page.drawText(d.name || 'Your Name', { x: margin, y, size: 24, font: bold, color: dark })
  const contact = [d.email, d.phone, d.location, d.website].filter(Boolean).join('  ·  ')
  if (contact) {
    const cW = reg.widthOfTextAtSize(contact, 9)
    page.drawText(contact, { x: margin + mw - cW, y: y + 6, size: 9, font: reg, color: gray })
  }
  y -= 20
  if (d.title.trim()) { page.drawText(d.title, { x: margin, y, size: 12, font: reg, color: accent }); y -= 14 }
  y -= 8
  page.drawRectangle({ x: margin, y, width: mw, height: 1, color: rgb(0.85,0.85,0.88) })
  y -= 24

  const ensureRoom = (needed: number) => { if (y - needed < margin) { page = doc.addPage([pw, ph]); y = ph - 64 } }
  const heading = (text: string) => {
    ensureRoom(24)
    page.drawText(text.toUpperCase(), { x: margin, y, size: 10.5, font: bold, color: accent })
    y -= 18
  }

  if (d.summary.trim()) {
    heading('Summary')
    for (const line of wrapText(reg, d.summary, 10.5, mw)) { ensureRoom(16); page.drawText(line, { x: margin, y, size: 10.5, font: reg, color: dark }); y -= 15 }
    y -= 14
  }

  if (d.experience.some(e => e.role || e.company || e.bullets.trim())) {
    heading('Experience')
    for (const exp of d.experience) {
      if (!exp.role && !exp.company && !exp.bullets.trim()) continue
      ensureRoom(32)
      page.drawText(exp.role || '', { x: margin, y, size: 11, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(exp.dates || '', 9)
      page.drawText(exp.dates || '', { x: margin + mw - datesW, y: y + 1, size: 9, font: reg, color: gray })
      y -= 14
      page.drawText(exp.company || '', { x: margin, y, size: 10, font: reg, color: gray }); y -= 16
      for (const bullet of exp.bullets.split('\n').map(b => b.trim()).filter(Boolean)) {
        const lines = wrapText(reg, bullet, 10, mw - 14)
        for (let i = 0; i < lines.length; i++) {
          ensureRoom(14)
          if (i === 0) page.drawText('–', { x: margin, y, size: 10, font: reg, color: dark })
          page.drawText(lines[i], { x: margin + 12, y, size: 10, font: reg, color: dark }); y -= 13.5
        }
      }
      y -= 12
    }
  }

  if (d.education.some(e => e.school || e.degree)) {
    heading('Education')
    for (const edu of d.education) {
      if (!edu.school && !edu.degree) continue
      ensureRoom(28)
      page.drawText(edu.degree || '', { x: margin, y, size: 11, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(edu.dates || '', 9)
      page.drawText(edu.dates || '', { x: margin + mw - datesW, y: y + 1, size: 9, font: reg, color: gray })
      y -= 14
      page.drawText(edu.school || '', { x: margin, y, size: 10, font: reg, color: gray }); y -= 20
    }
  }

  if (d.skills.trim()) {
    heading('Skills')
    const skillsLine = d.skills.split(',').map(s => s.trim()).filter(Boolean).join('   ·   ')
    for (const line of wrapText(reg, skillsLine, 10, mw)) { ensureRoom(16); page.drawText(line, { x: margin, y, size: 10, font: reg, color: dark }); y -= 15 }
  }

  return doc
}

// ── Creative: full-width color band header + two-column body ──────────────────
async function generateCreative(d: ResumeData): Promise<PDFDocument> {
  const doc  = await PDFDocument.create()
  const fv   = fontVariantsFor(d.fontFamily)
  const reg  = await doc.embedFont(fv.normal)
  const bold = await doc.embedFont(fv.bold)
  const [pw, ph] = PageSizes.A4
  const accent = hexToRgb(d.accentHex)
  const dark = rgb(0.16,0.18,0.22)
  const gray = rgb(0.45,0.47,0.52)
  const margin = 40
  const bandH = 108

  let page = doc.addPage([pw, ph])
  page.drawRectangle({ x: 0, y: ph - bandH, width: pw, height: bandH, color: accent })
  page.drawText(d.name || 'Your Name', { x: margin, y: ph - 54, size: 26, font: bold, color: rgb(1,1,1) })
  if (d.title.trim()) page.drawText(d.title, { x: margin, y: ph - 78, size: 13, font: reg, color: rgb(0.95,0.96,1) })

  let cy = ph - 36
  for (const c of [d.email, d.phone, d.location, d.website].filter(Boolean) as string[]) {
    const w = reg.widthOfTextAtSize(c, 9.5)
    page.drawText(c, { x: pw - margin - w, y: cy, size: 9.5, font: reg, color: rgb(0.95,0.96,1) })
    cy -= 13
  }

  const leftW = 175, colGap = 24
  const lx = margin, rx = margin + leftW + colGap
  const lw = leftW, rw = pw - rx - margin
  let ly = ph - bandH - 34
  let ry = ph - bandH - 34

  const newPage = () => { page = doc.addPage([pw, ph]); ly = ph - 50; ry = ph - 50 }
  const ensureL = (n: number) => { if (ly - n < margin) newPage() }
  const ensureR = (n: number) => { if (ry - n < margin) newPage() }

  const headingL = (text: string) => {
    ensureL(22)
    page.drawText(text.toUpperCase(), { x: lx, y: ly, size: 10, font: bold, color: accent })
    ly -= 5
    page.drawRectangle({ x: lx, y: ly - 2, width: 28, height: 1.5, color: accent })
    ly -= 14
  }
  const headingR = (text: string) => {
    ensureR(22)
    page.drawText(text.toUpperCase(), { x: rx, y: ry, size: 12, font: bold, color: accent })
    ry -= 6
    page.drawRectangle({ x: rx, y: ry - 2, width: rw, height: 1.5, color: accent })
    ry -= 16
  }

  // Left column: Skills + Education
  if (d.skills.trim()) {
    headingL('Skills')
    for (const skill of d.skills.split(',').map(s => s.trim()).filter(Boolean)) {
      for (const line of wrapText(reg, '• ' + skill, 9.5, lw)) { ensureL(13); page.drawText(line, { x: lx, y: ly, size: 9.5, font: reg, color: dark }); ly -= 13 }
    }
    ly -= 10
  }
  if (d.education.some(e => e.school || e.degree)) {
    headingL('Education')
    for (const edu of d.education) {
      if (!edu.school && !edu.degree) continue
      ensureL(38)
      for (const line of wrapText(bold, edu.degree || '', 10, lw)) { page.drawText(line, { x: lx, y: ly, size: 10, font: bold, color: dark }); ly -= 13 }
      for (const line of wrapText(reg, edu.school || '', 9.5, lw)) { ensureL(13); page.drawText(line, { x: lx, y: ly, size: 9.5, font: reg, color: gray }); ly -= 12.5 }
      if (edu.dates) { page.drawText(edu.dates, { x: lx, y: ly, size: 9, font: reg, color: gray }); ly -= 12.5 }
      ly -= 8
    }
  }

  // Right column: Summary + Experience
  if (d.summary.trim()) {
    headingR('Profile')
    for (const line of wrapText(reg, d.summary, 10.5, rw)) { ensureR(16); page.drawText(line, { x: rx, y: ry, size: 10.5, font: reg, color: dark }); ry -= 15 }
    ry -= 10
  }
  if (d.experience.some(e => e.role || e.company || e.bullets.trim())) {
    headingR('Experience')
    for (const exp of d.experience) {
      if (!exp.role && !exp.company && !exp.bullets.trim()) continue
      ensureR(34)
      page.drawText(exp.role || '', { x: rx, y: ry, size: 11.5, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(exp.dates || '', 9.5)
      page.drawText(exp.dates || '', { x: rx + rw - datesW, y: ry + 1, size: 9.5, font: reg, color: gray })
      ry -= 15
      page.drawText(exp.company || '', { x: rx, y: ry, size: 10, font: reg, color: accent }); ry -= 15
      for (const bullet of exp.bullets.split('\n').map(b => b.trim()).filter(Boolean)) {
        const lines = wrapText(reg, bullet, 10, rw - 14)
        for (let i = 0; i < lines.length; i++) {
          ensureR(14)
          if (i === 0) page.drawText('•', { x: rx, y: ry, size: 10, font: reg, color: dark })
          page.drawText(lines[i], { x: rx + 12, y: ry, size: 10, font: reg, color: dark }); ry -= 13.5
        }
      }
      ry -= 8
    }
  }

  return doc
}

// ── Compact: dense single column, ATS-friendly ─────────────────────────────────
async function generateCompact(d: ResumeData): Promise<PDFDocument> {
  const doc  = await PDFDocument.create()
  const fv   = fontVariantsFor(d.fontFamily)
  const reg  = await doc.embedFont(fv.normal)
  const bold = await doc.embedFont(fv.bold)
  const [pw, ph] = PageSizes.A4
  const accent = hexToRgb(d.accentHex)
  const dark = rgb(0.14,0.14,0.17)
  const gray = rgb(0.45,0.47,0.52)
  const margin = 46
  const mw = pw - margin * 2

  let page = doc.addPage([pw, ph])
  let y = ph - 50

  page.drawText(d.name || 'Your Name', { x: margin, y, size: 19, font: bold, color: dark })
  const contact = [d.email, d.phone, d.location, d.website].filter(Boolean).join('   |   ')
  if (contact) {
    const cW = reg.widthOfTextAtSize(contact, 8.5)
    page.drawText(contact, { x: margin + mw - cW, y: y + 4, size: 8.5, font: reg, color: gray })
  }
  y -= 16
  if (d.title.trim()) page.drawText(d.title, { x: margin, y, size: 10.5, font: reg, color: gray })
  y -= 10
  page.drawRectangle({ x: margin, y, width: mw, height: 1.2, color: accent })
  y -= 16

  const ensureRoom = (needed: number) => { if (y - needed < margin) { page = doc.addPage([pw, ph]); y = ph - 50 } }
  const heading = (text: string) => {
    ensureRoom(18)
    page.drawText(text.toUpperCase(), { x: margin, y, size: 9.5, font: bold, color: accent })
    y -= 4
    page.drawRectangle({ x: margin, y: y - 1, width: mw, height: 0.75, color: rgb(0.85,0.85,0.88) })
    y -= 12
  }

  if (d.summary.trim()) {
    heading('Summary')
    for (const line of wrapText(reg, d.summary, 9.5, mw)) { ensureRoom(12.5); page.drawText(line, { x: margin, y, size: 9.5, font: reg, color: dark }); y -= 12.5 }
    y -= 8
  }

  if (d.experience.some(e => e.role || e.company || e.bullets.trim())) {
    heading('Experience')
    for (const exp of d.experience) {
      if (!exp.role && !exp.company && !exp.bullets.trim()) continue
      ensureRoom(26)
      const roleLine = [exp.role, exp.company].filter(Boolean).join('  —  ')
      page.drawText(roleLine, { x: margin, y, size: 10, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(exp.dates || '', 8.5)
      page.drawText(exp.dates || '', { x: margin + mw - datesW, y: y + 1, size: 8.5, font: reg, color: gray })
      y -= 13
      for (const bullet of exp.bullets.split('\n').map(b => b.trim()).filter(Boolean)) {
        const lines = wrapText(reg, bullet, 9.5, mw - 12)
        for (let i = 0; i < lines.length; i++) {
          ensureRoom(12)
          if (i === 0) page.drawText('-', { x: margin, y, size: 9.5, font: reg, color: dark })
          page.drawText(lines[i], { x: margin + 10, y, size: 9.5, font: reg, color: dark }); y -= 12
        }
      }
      y -= 6
    }
  }

  if (d.education.some(e => e.school || e.degree)) {
    heading('Education')
    for (const edu of d.education) {
      if (!edu.school && !edu.degree) continue
      ensureRoom(22)
      const eduLine = [edu.degree, edu.school].filter(Boolean).join('  —  ')
      page.drawText(eduLine, { x: margin, y, size: 10, font: bold, color: dark })
      const datesW = reg.widthOfTextAtSize(edu.dates || '', 8.5)
      page.drawText(edu.dates || '', { x: margin + mw - datesW, y: y + 1, size: 8.5, font: reg, color: gray })
      y -= 16
    }
  }

  if (d.skills.trim()) {
    heading('Skills')
    const skillsLine = d.skills.split(',').map(s => s.trim()).filter(Boolean).join('   ·   ')
    for (const line of wrapText(reg, skillsLine, 9.5, mw)) { ensureRoom(12.5); page.drawText(line, { x: margin, y, size: 9.5, font: reg, color: dark }); y -= 12.5 }
  }

  return doc
}

const TEMPLATES: { id: Template; label: string; desc: string }[] = [
  { id: 'modern',   label: 'Modern',   desc: 'Accent sidebar with contact & skills' },
  { id: 'classic',  label: 'Classic',  desc: 'Centered header, underlined sections' },
  { id: 'minimal',  label: 'Minimal',  desc: 'Clean, lots of whitespace' },
  { id: 'creative', label: 'Creative', desc: 'Color band header, two columns' },
  { id: 'compact',  label: 'Compact',  desc: 'Dense, ATS-friendly single column' },
]

// ── Wizard steps ──────────────────────────────────────────────────────────────
const STEPS = [
  { id: 'template',   label: 'Style',       icon: '🎨' },
  { id: 'personal',   label: 'Contact',     icon: '👤' },
  { id: 'summary',    label: 'Summary',     icon: '📝' },
  { id: 'experience', label: 'Experience',  icon: '💼' },
  { id: 'education',  label: 'Education',   icon: '🎓' },
  { id: 'skills',     label: 'Skills',      icon: '⚡' },
  { id: 'review',     label: 'Review',      icon: '✅' },
]

export default function ResumeModal({ onClose, onCreated }: Props) {
  const [step, setStep]           = useState(0)
  const [template, setTemplate]   = useState<Template>('modern')
  const [accentHex, setAccentHex] = useState('#2563eb')
  const [fontFamily, setFontFamily] = useState('Helvetica')
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')

  const [name, setName]         = useState('')
  const [title, setTitle]       = useState('')
  const [email, setEmail]       = useState('')
  const [phone, setPhone]       = useState('')
  const [location, setLocation] = useState('')
  const [website, setWebsite]   = useState('')
  const [summary, setSummary]   = useState('')
  const [skills, setSkills]     = useState('')
  const [experience, setExperience] = useState<ExpEntry[]>([{ id: uid(), role: '', company: '', dates: '', bullets: '' }])
  const [education, setEducation]   = useState<EduEntry[]>([{ id: uid(), school: '', degree: '', dates: '' }])
  const [hasSavedProfile, setHasSavedProfile] = useState(false)
  const [saveMsg, setSaveMsg] = useState('')

  useEffect(() => { setHasSavedProfile(!!localStorage.getItem(PROFILE_KEY)) }, [])

  const saveProfile = () => {
    const profile: SavedProfile = { template, accentHex, fontFamily, name, title, email, phone, location, website, summary, skills, experience, education }
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile))
    setHasSavedProfile(true); setSaveMsg('Saved!'); setTimeout(() => setSaveMsg(''), 2000)
  }

  const loadProfile = () => {
    const raw = localStorage.getItem(PROFILE_KEY); if (!raw) return
    try {
      const p: SavedProfile = JSON.parse(raw)
      setTemplate(p.template); setAccentHex(p.accentHex); setFontFamily(p.fontFamily ?? 'Helvetica')
      setName(p.name); setTitle(p.title); setEmail(p.email); setPhone(p.phone)
      setLocation(p.location); setWebsite(p.website); setSummary(p.summary); setSkills(p.skills)
      setExperience(p.experience?.length ? p.experience : [{ id: uid(), role: '', company: '', dates: '', bullets: '' }])
      setEducation(p.education?.length ? p.education : [{ id: uid(), school: '', degree: '', dates: '' }])
    } catch { /* ignore */ }
  }

  const clearProfile = () => { localStorage.removeItem(PROFILE_KEY); setHasSavedProfile(false) }

  const addExp = () => setExperience(p => [...p, { id: uid(), role: '', company: '', dates: '', bullets: '' }])
  const removeExp = (id: string) => setExperience(p => p.filter(e => e.id !== id))
  const updateExp = (id: string, patch: Partial<ExpEntry>) => setExperience(p => p.map(e => e.id === id ? { ...e, ...patch } : e))

  const addEdu = () => setEducation(p => [...p, { id: uid(), school: '', degree: '', dates: '' }])
  const removeEdu = (id: string) => setEducation(p => p.filter(e => e.id !== id))
  const updateEdu = (id: string, patch: Partial<EduEntry>) => setEducation(p => p.map(e => e.id === id ? { ...e, ...patch } : e))

  const validate = (): string => {
    if (step === 1 && !name.trim()) return 'Please enter your full name.'
    return ''
  }

  const next = () => {
    const err = validate(); if (err) { setError(err); return }
    setError(''); setStep(s => Math.min(s + 1, STEPS.length - 1))
  }
  const back = () => { setError(''); setStep(s => Math.max(s - 1, 0)) }

  const create = async () => {
    setError('')
    if (!name.trim()) { setError('Name is required'); return }
    setLoading(true)
    try {
      const data: ResumeData = { name, title, email, phone, location, website, summary, skills, experience, education, accentHex, fontFamily }
      const doc = template === 'modern'   ? await generateModern(data)
                : template === 'classic'  ? await generateClassic(data)
                : template === 'creative' ? await generateCreative(data)
                : template === 'compact'  ? await generateCompact(data)
                : await generateMinimal(data)
      const bytes = await doc.save()
      const safeName = (name.trim() || 'resume').replace(/\s+/g, '_')
      onCreated(new File([bytes], `${safeName}_resume.pdf`, { type: 'application/pdf' }))
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create resume')
    } finally { setLoading(false) }
  }

  // ── Step content ─────────────────────────────────────────────────────────────
  const renderStep = () => {
    switch (step) {
      case 0: return (
        <div className="wz-step">
          <div className="wz-step-title">Choose a template</div>
          <div className="wz-step-sub">Pick the layout that best fits your style. You can change it later.</div>
          <div className="resume-template-grid large">
            {TEMPLATES.map(t => (
              <button key={t.id} className={`resume-template-card ${template === t.id ? 'active' : ''}`}
                onClick={() => setTemplate(t.id)}>
                <div className={`resume-mock resume-mock-${t.id}`} style={{ ['--mock-accent' as string]: accentHex }}>
                  <div className="mock-block" /><div className="mock-line w60" /><div className="mock-line w40" />
                  <div className="mock-line w80" /><div className="mock-line w70" />
                </div>
                <span className="resume-template-label">{t.label}</span>
                <span className="resume-template-desc">{t.desc}</span>
              </button>
            ))}
          </div>
          <div className="wz-row-options">
            <div className="wz-option-group">
              <span className="wz-option-label">Accent color</span>
              <div className="resume-accent-row">
                {ACCENTS.map(c => (
                  <button key={c} className={`resume-accent-swatch ${accentHex === c ? 'active' : ''}`}
                    style={{ background: c }} onClick={() => setAccentHex(c)} />
                ))}
                <input type="color" className="color-picker" value={accentHex} onChange={e => setAccentHex(e.target.value)} />
              </div>
            </div>
            <div className="wz-option-group">
              <span className="wz-option-label">Font</span>
              <select className="font-select" value={fontFamily} onChange={e => setFontFamily(e.target.value)} style={{ fontFamily }}>
                {FONT_NAMES.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
              </select>
            </div>
          </div>
        </div>
      )

      case 1: return (
        <div className="wz-step">
          <div className="wz-step-title">Contact information</div>
          <div className="wz-step-sub">This appears at the top of your resume. Only fill what you want shown.</div>
          <div className="form-row two-col">
            <label className="field-label">Full name <span className="req">*</span>
              <input className="field-input" autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Jane Doe" />
            </label>
            <label className="field-label">Job title
              <input className="field-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Product Designer" />
            </label>
          </div>
          <div className="form-row two-col">
            <label className="field-label">Email
              <input className="field-input" value={email} onChange={e => setEmail(e.target.value)} placeholder="jane@example.com" />
            </label>
            <label className="field-label">Phone
              <input className="field-input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+1 555 123 4567" />
            </label>
          </div>
          <div className="form-row two-col">
            <label className="field-label">Location
              <input className="field-input" value={location} onChange={e => setLocation(e.target.value)} placeholder="New York, NY" />
            </label>
            <label className="field-label">Website / LinkedIn
              <input className="field-input" value={website} onChange={e => setWebsite(e.target.value)} placeholder="linkedin.com/in/janedoe" />
            </label>
          </div>
        </div>
      )

      case 2: return (
        <div className="wz-step">
          <div className="wz-step-title">Professional summary</div>
          <div className="wz-step-sub">A 2–4 sentence overview of your experience and what makes you a great hire. Optional but recommended.</div>
          <textarea className="text-area wz-big-area" rows={8} autoFocus value={summary}
            onChange={e => setSummary(e.target.value)}
            placeholder="Results-driven product designer with 6+ years crafting intuitive digital experiences for B2B and consumer products. Passionate about bridging user research with elegant visual design." />
          <p className="wz-char-count">{summary.length} characters</p>
        </div>
      )

      case 3: return (
        <div className="wz-step">
          <div className="wz-step-title">Work experience</div>
          <div className="wz-step-sub">Add your roles from most recent to oldest. Highlights are bullet points on the resume.</div>
          {experience.map((exp, i) => (
            <div key={exp.id} className="wz-entry">
              <div className="wz-entry-header">
                <span className="wz-entry-num">Role {i + 1}</span>
                {experience.length > 1 && (
                  <button className="wz-remove-btn" onClick={() => removeExp(exp.id)}>✕ Remove</button>
                )}
              </div>
              <div className="form-row two-col">
                <label className="field-label">Job title
                  <input className="field-input" value={exp.role} onChange={e => updateExp(exp.id, { role: e.target.value })} placeholder="Senior Engineer" />
                </label>
                <label className="field-label">Company
                  <input className="field-input" value={exp.company} onChange={e => updateExp(exp.id, { company: e.target.value })} placeholder="Acme Inc." />
                </label>
              </div>
              <label className="field-label">Dates
                <input className="field-input" value={exp.dates} onChange={e => updateExp(exp.id, { dates: e.target.value })} placeholder="Jan 2022 – Present" />
              </label>
              <label className="field-label">Key highlights <span className="wz-hint">(one per line — these become bullet points)</span>
                <textarea className="text-area" rows={4} value={exp.bullets}
                  onChange={e => updateExp(exp.id, { bullets: e.target.value })}
                  placeholder={"Led a team of 5 engineers to ship X on time\nIncreased conversion by 20% through A/B testing"} />
              </label>
            </div>
          ))}
          <button className="wz-add-btn" onClick={addExp}>+ Add another role</button>
        </div>
      )

      case 4: return (
        <div className="wz-step">
          <div className="wz-step-title">Education</div>
          <div className="wz-step-sub">Degrees, certifications, bootcamps — list whatever is most relevant.</div>
          {education.map((edu, i) => (
            <div key={edu.id} className="wz-entry">
              <div className="wz-entry-header">
                <span className="wz-entry-num">Entry {i + 1}</span>
                {education.length > 1 && (
                  <button className="wz-remove-btn" onClick={() => removeEdu(edu.id)}>✕ Remove</button>
                )}
              </div>
              <div className="form-row two-col">
                <label className="field-label">Degree / Certification
                  <input className="field-input" value={edu.degree} onChange={e => updateEdu(edu.id, { degree: e.target.value })} placeholder="B.S. Computer Science" />
                </label>
                <label className="field-label">School / Institution
                  <input className="field-input" value={edu.school} onChange={e => updateEdu(edu.id, { school: e.target.value })} placeholder="State University" />
                </label>
              </div>
              <label className="field-label">Dates
                <input className="field-input" value={edu.dates} onChange={e => updateEdu(edu.id, { dates: e.target.value })} placeholder="2018 – 2022" />
              </label>
            </div>
          ))}
          <button className="wz-add-btn" onClick={addEdu}>+ Add another entry</button>
        </div>
      )

      case 5: return (
        <div className="wz-step">
          <div className="wz-step-title">Skills</div>
          <div className="wz-step-sub">List your top skills separated by commas. Keep it concise — aim for 8–15 skills.</div>
          <input className="field-input wz-skills-input" autoFocus value={skills}
            onChange={e => setSkills(e.target.value)}
            placeholder="TypeScript, React, Figma, Leadership, A/B Testing, SQL, Python" />
          {skills.trim() && (
            <div className="wz-skill-chips">
              {skills.split(',').map(s => s.trim()).filter(Boolean).map(s => (
                <span key={s} className="wz-skill-chip">{s}</span>
              ))}
            </div>
          )}
        </div>
      )

      case 6: return (
        <div className="wz-step">
          <div className="wz-step-title">Review & create</div>
          <div className="wz-step-sub">Everything looks good? Hit Create Resume to generate your PDF.</div>
          <div className="wz-review-grid">
            <div className="wz-review-row">
              <span className="wz-review-label">Template</span>
              <span className="wz-review-val">
                <span className="wz-review-dot" style={{ background: accentHex }} />
                {TEMPLATES.find(t => t.id === template)?.label} · {fontFamily}
              </span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Name</span>
              <span className="wz-review-val">{name || <em className="wz-empty">Not set</em>}</span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Title</span>
              <span className="wz-review-val">{title || <em className="wz-empty">Not set</em>}</span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Contact</span>
              <span className="wz-review-val">{[email, phone, location, website].filter(Boolean).join(' · ') || <em className="wz-empty">None</em>}</span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Summary</span>
              <span className="wz-review-val">{summary.trim() ? `${summary.slice(0, 80)}${summary.length > 80 ? '…' : ''}` : <em className="wz-empty">None</em>}</span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Experience</span>
              <span className="wz-review-val">{experience.filter(e => e.role || e.company).length} role(s)</span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Education</span>
              <span className="wz-review-val">{education.filter(e => e.school || e.degree).length} entr{education.filter(e => e.school || e.degree).length === 1 ? 'y' : 'ies'}</span>
            </div>
            <div className="wz-review-row">
              <span className="wz-review-label">Skills</span>
              <span className="wz-review-val">{skills.split(',').map(s => s.trim()).filter(Boolean).length} listed</span>
            </div>
          </div>
          {!name.trim() && <p className="modal-error">⚠ Name is required — go back to Contact to fill it in.</p>}
        </div>
      )
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal resume-modal wz-modal">

        {/* Header */}
        <div className="modal-header wz-header">
          <h2>📋 Resume Builder</h2>
          <div className="resume-profile-actions">
            {saveMsg && <span className="resume-save-msg">{saveMsg}</span>}
            {hasSavedProfile && <button className="btn-secondary" onClick={loadProfile}>Load profile</button>}
            <button className="btn-secondary" onClick={saveProfile}>Save profile</button>
            {hasSavedProfile && <button className="btn-secondary" onClick={clearProfile}>Clear</button>}
          </div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        {/* Step indicator */}
        <div className="wz-steps-bar">
          {STEPS.map((s, i) => (
            <button key={s.id}
              className={`wz-step-dot ${i === step ? 'active' : ''} ${i < step ? 'done' : ''}`}
              onClick={() => { if (i < step || i === step + 1) { const err = validate(); if (!err) { setError(''); setStep(i) } } }}
              title={s.label}>
              <span className="wz-dot-icon">{i < step ? '✓' : s.icon}</span>
              <span className="wz-dot-label">{s.label}</span>
            </button>
          ))}
          <div className="wz-steps-line" style={{ width: `${(step / (STEPS.length - 1)) * 100}%` }} />
        </div>

        {/* Step body */}
        <div className="modal-body wz-body">
          {renderStep()}
          {error && <p className="modal-error">{error}</p>}
        </div>

        {/* Footer navigation */}
        <div className="modal-footer wz-footer">
          {step > 0
            ? <button className="btn-secondary" onClick={back}>← Back</button>
            : <button className="btn-secondary" onClick={onClose}>Cancel</button>
          }
          <span className="wz-step-count">{step + 1} / {STEPS.length}</span>
          {step < STEPS.length - 1
            ? <button className="btn-primary" onClick={next}>Next →</button>
            : <button className="btn-primary" onClick={create} disabled={loading || !name.trim()}>
                {loading ? 'Creating…' : '🚀 Create Resume'}
              </button>
          }
        </div>
      </div>
    </div>
  )
}
