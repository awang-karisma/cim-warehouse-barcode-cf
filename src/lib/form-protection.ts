import type { Feature } from 'write-excel-file/universal-single-thread'

type FileContent = ArrayBuffer | Blob

export function formProtection(firstRow: number, lastRow: number): Feature<FileContent> {
  const unlockedStyles = new Set<number>()

  return {
    files: {
      transform: {
        'xl/worksheets/sheet{id}.xml': {
          transformElementAttributes(tagName, attributes, _index, _options, properties) {
            if (tagName === 'c' && properties.sheetIndex === 0) {
              const match = /^([G-L])(\d+)$/.exec(String(attributes.r))
              if (match && Number(match[2]) >= firstRow && Number(match[2]) <= lastRow) {
                unlockedStyles.add(Number(attributes.s ?? 0))
              }
            }
            return attributes
          },
          transform(xml) {
            return xml.replace(
              /<sheetData\s*\/>|<\/sheetData>/,
              (tag) => `${tag}<sheetProtection sheet="1" objects="1" scenarios="1"/>`,
            )
          },
        },
        'xl/styles.xml': {
          transform(xml) {
            return xml.replace(/(<cellXfs\b[^>]*>)([\s\S]*?)(<\/cellXfs>)/, (_match, open: string, content: string, close: string) => {
              let index = 0
              const updated = content.replace(/<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g, (xf, attributes: string, inner: string | undefined) => {
                if (!unlockedStyles.has(index++)) return xf
                const protectedAttributes = attributes.replace(/\s+applyProtection="[^"]*"/g, '')
                const children = (inner ?? '').replace(/<protection\b[^>]*\/>|<protection\b[^>]*>[\s\S]*?<\/protection>/g, '')
                return `<xf${protectedAttributes} applyProtection="1">${children}<protection locked="0"/></xf>`
              })
              return open + updated + close
            })
          },
        },
        'xl/workbook.xml': {
          transformElementAttributes(tagName, attributes) {
            if (tagName === 'sheet' && attributes.name === 'Identity') {
              return { ...attributes, state: 'veryHidden' }
            }
            if (tagName === 'calcPr') {
              return { ...attributes, fullCalcOnLoad: 1 }
            }
            return attributes
          },
          transform(xml) {
            return xml.replace('<bookViews', '<workbookProtection lockStructure="1"/><bookViews')
          },
        },
      },
    },
  }
}
