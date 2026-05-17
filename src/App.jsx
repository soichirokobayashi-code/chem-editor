import { useState, useEffect } from 'react'
import { Editor } from 'ketcher-react'
import { StandaloneStructServiceProvider } from 'ketcher-standalone'
import 'ketcher-react/dist/index.css'

const structServiceProvider = new StandaloneStructServiceProvider()

function isCASNumber(text) {
  return /^\d{2,7}-\d{2}-\d$/.test(text.trim())
}

function extractCASFromSynonyms(synonyms = []) {
  const casRegex = /\b\d{2,7}-\d{2}-\d\b/g
  const found = []

  for (const s of synonyms) {
    const matches = s.match(casRegex) || []
    for (const m of matches) {
      if (!found.includes(m)) found.push(m)
    }
  }

  return found
}

function looksLikeSmiles(text) {
  const q = text.trim()

  if (!q) return false

  // 日本語や空白を含むものはSMILES扱いしない
  if (/[^\x00-\x7F]/.test(q)) return false
  if (/\s/.test(q)) return false

  // 化合物名っぽい英単語だけならSMILES扱いしない
  if (/^[a-zA-Z-]+$/.test(q)) return false

  // SMILESでよく使う記号・数字・元素表記を含む場合だけ許可
  return /[=#()\[\]@+\-\\/0-9]/.test(q)
}

async function fetchCASByCID(cid) {
  try {
    const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/synonyms/JSON`
    const res = await fetch(url)
    if (!res.ok) return []

    const data = await res.json()
    const synonyms = data.InformationList.Information[0].Synonym || []
    return extractCASFromSynonyms(synonyms)
  } catch {
    return []
  }
}

function downloadText(filename, text, type) {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function getLargestSvg() {
  const svgs = [...document.querySelectorAll('svg')]
  let best = null
  let bestArea = 0

  for (const svg of svgs) {
    const r = svg.getBoundingClientRect()
    const area = r.width * r.height

    if (r.width > 300 && r.height > 250 && area > bestArea) {
      best = svg
      bestArea = area
    }
  }

  return best
}

function makeBlackTransparentSvg() {
  const svg = getLargestSvg()
  if (!svg) throw new Error('SVGが見つかりませんでした')

  const clone = svg.cloneNode(true)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')

  const originalElements = [...svg.querySelectorAll('*')]
  const cloneElements = [...clone.querySelectorAll('*')]

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  originalElements.forEach((el, i) => {
    const tag = el.tagName.toLowerCase()

    if (!['path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'text'].includes(tag)) {
      return
    }

    const stroke = el.getAttribute('stroke')
    const fill = el.getAttribute('fill')

    if (stroke === 'none' && fill === 'none') {
      return
    }

    try {
      const b = el.getBBox()

      if (!b || b.width === 0 || b.height === 0) return
      if (b.width > 1200 || b.height > 900) return

      minX = Math.min(minX, b.x)
      minY = Math.min(minY, b.y)
      maxX = Math.max(maxX, b.x + b.width)
      maxY = Math.max(maxY, b.y + b.height)
    } catch {
      return
    }

    const c = cloneElements[i]
    if (!c) return

    if (fill && fill !== 'none' && !fill.includes('url')) {
      c.setAttribute('fill', 'black')
    }

    if (stroke && stroke !== 'none' && !stroke.includes('url')) {
      c.setAttribute('stroke', 'black')
    }

    if (tag === 'text') {
      c.setAttribute('fill', 'black')
      c.setAttribute('stroke', 'none')
    }
  })

  clone.querySelectorAll('rect, foreignObject').forEach((el) => {
    el.remove()
  })

  if (!Number.isFinite(minX)) {
    throw new Error('構造部分の範囲を取得できませんでした')
  }

  const pad = 12

  const structureWidth = maxX - minX
  const structureHeight = maxY - minY

  const canvasWidth = structureWidth + pad * 2
  const canvasHeight = structureHeight + pad * 2

  const centerX = minX + structureWidth / 2
  const centerY = minY + structureHeight / 2

  const x = centerX - canvasWidth / 2
  const y = centerY - canvasHeight / 2

  clone.setAttribute('viewBox', `${x} ${y} ${canvasWidth} ${canvasHeight}`)
  clone.setAttribute('width', Math.ceil(canvasWidth))
  clone.setAttribute('height', Math.ceil(canvasHeight))
  clone.style.background = 'transparent'

  return new XMLSerializer().serializeToString(clone)
}

function svgToPngDownload(svgText, filename, transparent = true, scale = 3) {
  const img = new Image()
  const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)

  img.onload = () => {
    const canvas = document.createElement('canvas')
    canvas.width = img.width * scale
    canvas.height = img.height * scale

    const ctx = canvas.getContext('2d')

    if (!transparent) {
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }

    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0)

    canvas.toBlob((blob) => {
      if (!blob) return

      const pngUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = pngUrl
      a.download = filename
      a.click()

      URL.revokeObjectURL(pngUrl)
      URL.revokeObjectURL(url)
    }, 'image/png')
  }

  img.onerror = () => {
    URL.revokeObjectURL(url)
  }

  img.src = url
}

function svgTextToPngBlob(svgText, transparent = true, scale = 3) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(svgBlob)

    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = img.width * scale
      canvas.height = img.height * scale

      const ctx = canvas.getContext('2d')

      if (!transparent) {
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }

      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0)

      canvas.toBlob((blob) => {
        URL.revokeObjectURL(url)

        if (!blob) reject(new Error('PNG変換に失敗しました'))
        else resolve(blob)
      }, 'image/png')
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('SVG画像の読み込みに失敗しました'))
    }

    img.src = url
  })
}

function extractInfoValue(text, label) {
  if (!text) return null
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`${escapedLabel}:\\s*([^\\n]+)`)
  const match = text.match(regex)
  return match ? match[1].trim() : null
}

function generateAffinitySummary(info) {
  const dP = Number(
    extractInfoValue(info, 'δP(final)') ||
    extractInfoValue(info, 'δP(anchor)')
  )

  const dH = Number(
    extractInfoValue(info, 'δH(final)') ||
    extractInfoValue(info, 'δH(anchor)')
  )

  const logP = Number(
    extractInfoValue(info, 'LogP')
  )

  let solventClass = 'Balanced organic'
  let polarity = 'Moderate'
  let hydrogenBonding = 'Moderate'
  let recommendation = 'General organic solvents'
  let confidence = 'Medium'

  if (dP >= 8) {
    solventClass = 'Polar aprotic'
    polarity = 'High'
    recommendation = 'Ketones / amides / polar aprotic solvents'
  }

  if (dP <= 4) {
    solventClass = 'Low polarity organic'
    polarity = 'Low'
    recommendation = 'Hydrocarbons / ethers'
  }

  if (dH >= 10) {
    hydrogenBonding = 'Strong'
  } else if (dH <= 5) {
    hydrogenBonding = 'Weak'
  }

  if (logP >= 3) {
    confidence = 'Moderate'
  }

  return {
    solventClass,
    polarity,
    hydrogenBonding,
    recommendation,
    confidence,
  }
}

function extractNearestSolvents(text) {
  if (!text) return []

  const lines = text.split('\n')
  const solventLines = lines.filter(line => line.trim().startsWith('- '))

  return solventLines.map(line => {
    const match = line.match(/- (.*?): Ra=([\d.]+) \((.*?)\)/)
    if (!match) return null

    return {
      name: match[1],
      ra: match[2],
      hsp: match[3],
    }
  }).filter(Boolean)
}

function HSPScatterMap({ dP, dH, solvents }) {
  const moleculeP = Number(dP)
  const moleculeH = Number(dH)

  const validSolvents = solvents
    .map((s) => {
      const values = s.hsp.split(',').map((v) => Number(v.trim()))
      return {
        ...s,
        d: values[0],
        p: values[1],
        h: values[2],
        ra: Number(s.ra),
      }
    })
    .filter((s) => Number.isFinite(s.p) && Number.isFinite(s.h))

  const hasMolecule = Number.isFinite(moleculeP) && Number.isFinite(moleculeH)

  if (!hasMolecule && validSolvents.length === 0) {
    return (
      <div className="hsp-map-empty">
        HSP map will appear after backend analysis
      </div>
    )
  }

  const points = [
    ...validSolvents.map((s) => ({ x: s.p, y: s.h })),
    ...(hasMolecule ? [{ x: moleculeP, y: moleculeH }] : []),
  ]

  const minX = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x)) - 3))
  const maxX = Math.ceil(Math.max(...points.map((p) => p.x)) + 3)
  const minY = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)) - 3))
  const maxY = Math.ceil(Math.max(...points.map((p) => p.y)) + 3)

  const width = 300
  const height = 150
  const pad = 28

  const sx = (x) => pad + ((x - minX) / Math.max(maxX - minX, 1)) * (width - pad * 2)
  const sy = (y) => height - pad - ((y - minY) / Math.max(maxY - minY, 1)) * (height - pad * 2)

  return (
    <div className="hsp-map-card">
      <div className="hsp-map-head">
        <span>Hansen 2D Map</span>
        <strong>δP / δH</strong>
      </div>

      <svg className="hsp-map-svg" viewBox={`0 0 ${width} ${height}`} role="img">
        <rect x="0" y="0" width={width} height={height} rx="12" />

        {[0.25, 0.5, 0.75].map((t) => (
          <g key={t}>
            <line
              className="hsp-grid-line"
              x1={pad + (width - pad * 2) * t}
              y1={pad}
              x2={pad + (width - pad * 2) * t}
              y2={height - pad}
            />
            <line
              className="hsp-grid-line"
              x1={pad}
              y1={pad + (height - pad * 2) * t}
              x2={width - pad}
              y2={pad + (height - pad * 2) * t}
            />
          </g>
        ))}

        <line className="hsp-axis" x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} />
        <line className="hsp-axis" x1={pad} y1={pad} x2={pad} y2={height - pad} />

        <text className="hsp-axis-label" x={width - pad} y={height - 8} textAnchor="end">
          δP
        </text>
        <text className="hsp-axis-label" x={8} y={pad - 8}>
          δH
        </text>

        {validSolvents.map((s, index) => (
          <g key={`${s.name}-${index}`}>
            <circle
              className="hsp-solvent-dot"
              cx={sx(s.p)}
              cy={sy(s.h)}
              r={4}
            />
            <text
              className="hsp-solvent-label"
              x={sx(s.p) + 7}
              y={sy(s.h) + 3}
            >
              {s.name}
            </text>
          </g>
        ))}

        {hasMolecule && (
          <g>
            <circle
              className="hsp-molecule-halo"
              cx={sx(moleculeP)}
              cy={sy(moleculeH)}
              r={12}
            />
            <circle
              className="hsp-molecule-dot"
              cx={sx(moleculeP)}
              cy={sy(moleculeH)}
              r={5}
            />
            <text
              className="hsp-molecule-label"
              x={sx(moleculeP) + 9}
              y={sy(moleculeH) - 8}
            >
              molecule
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}

function App() {
  const [ketcher, setKetcher] = useState(null)
  const [query, setQuery] = useState('N-cyclohexylmaleimide')
  const [inputType, setInputType] = useState('auto')
  const [smiles, setSmiles] = useState('')
  const [molfile, setMolfile] = useState('')
  const [info, setInfo] = useState('')
  const [status, setStatus] = useState('Ketcher loading...')
  const [compoundIdentity, setCompoundIdentity] = useState({
    cas: '',
    iupac: '',
    common: '',
  })
  const [pngScale, setPngScale] = useState(3)
  const [openMenu, setOpenMenu] = useState(null)
  const [rawReportOpen, setRawReportOpen] = useState(false)
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('chemHistory') || '[]')
    } catch {
      return []
    }
  })

  useEffect(() => {
    const handleDragOver = (e) => {
      e.preventDefault()
      e.stopPropagation()
    }
  
    const handleDrop = async (e) => {
      e.preventDefault()
      e.stopPropagation()
  
      if (!window.ketcher) {
        setStatus('Error: Ketcher is not ready')
        return
      }
  
      const file = e.dataTransfer?.files?.[0]
  
      if (!file) {
        setStatus('Error: ファイルが見つかりません')
        return
      }
  
      const fileName = file.name.toLowerCase()
  
      if (
        !fileName.endsWith('.mol') &&
        !fileName.endsWith('.sdf') &&
        !fileName.endsWith('.rxn')
      ) {
        setStatus('Error: MOL / SDF / RXN ファイルのみ対応です')
        return
      }
  
      try {
        const text = await file.text()
  
        await window.ketcher.setMolecule(text)
  
        const s = await window.ketcher.getSmiles()
        const m = await window.ketcher.getMolfile()
  
        setSmiles(s)
        setMolfile(m)
        setInfo(`Loaded file: ${file.name}`)
        
        addToHistory({
          smiles: s,
          name: file.name,
          cas: ''
        })
        
        setStatus(`File loaded: ${file.name}`)


      } catch (err) {
        setStatus(`Error: ファイル読み込みに失敗しました: ${err.message}`)
      }
    }
  
    window.addEventListener('dragover', handleDragOver, true)
    window.addEventListener('drop', handleDrop, true)
  
    return () => {
      window.removeEventListener('dragover', handleDragOver, true)
      window.removeEventListener('drop', handleDrop, true)
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e) => {
      const key = e.key.toLowerCase()
  
      // 入力欄・textarea入力中は邪魔しない
      const tag = e.target.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
  
      // Ctrl + Enter：構造読み込み
      if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault()
        loadStructure()
        return
      }
  
      // Ctrl + E：描いた構造を出力
      if (e.ctrlKey && key === 'e') {
        e.preventDefault()
        exportStructure()
        return
      }
  
      // Ctrl + K：自動整形
      if (e.ctrlKey && key === 'k') {
        e.preventDefault()
        cleanStructure()
        return
      }
  
      // Ctrl + Shift + C：透明PNGコピー
      if (e.ctrlKey && e.shiftKey && key === 'c') {
        e.preventDefault()
        copyPngTransparentToClipboard()
        return
      }
  
      // Ctrl + S：SVG保存
      if (e.ctrlKey && key === 's') {
        e.preventDefault()
        saveSvgTransparent()
        return
      }
    }
  
    window.addEventListener('keydown', handleKeyDown)
  
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [
    ketcher,
    query,
    inputType,
    pngScale,
    history
  ])

  const onEditorInit = (editor) => {
    setKetcher(editor)
    window.ketcher = editor
    setStatus('Ketcher ready')
  }

  const addToHistory = (item) => {
    if (!item?.smiles) return
  
    const newItem = {
      smiles: item.smiles,
      name: item.name || '',
      cas: item.cas || '',
      date: new Date().toLocaleString()
    }
  
    const updated = [
      newItem,
      ...history.filter((h) => h.smiles !== newItem.smiles)
    ].slice(0, 10)
  
    setHistory(updated)
    localStorage.setItem('chemHistory', JSON.stringify(updated))
  }

  const loadFromHistory = async (item) => {
    if (!ketcher) {
      setStatus('Error: Ketcher is not ready')
      return
    }
  
    try {
      await ketcher.setMolecule(item.smiles)
  
      setQuery(item.name || item.cas || item.smiles)
      setSmiles(item.smiles)
      setMolfile(await ketcher.getMolfile())
      setInfo(
  `Loaded from history
  Name: ${item.name || 'N/A'}
  CAS RN: ${item.cas || 'N/A'}
  SMILES: ${item.smiles}`
      )
      setStatus('Loaded from history')
    } catch (e) {
      setStatus(`Error: 履歴から読み込めませんでした: ${e.message}`)
    }
  }

  const clearHistory = () => {
    setHistory([])
    localStorage.removeItem('chemHistory')
    setStatus('History cleared')
  }

  const fetchPubChemByName = async (q) => {
    const cidUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(q)}/cids/JSON`
    const cidRes = await fetch(cidUrl)
    if (!cidRes.ok) throw new Error('PubChemで見つかりませんでした')

    const cidData = await cidRes.json()
    const cid = cidData.IdentifierList.CID[0]

    const propUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/property/MolecularFormula,MolecularWeight,ConnectivitySMILES,CanonicalSMILES,IsomericSMILES,IUPACName/JSON`
    const propRes = await fetch(propUrl)
    if (!propRes.ok) throw new Error('PubChem情報が取得できませんでした')

    const propData = await propRes.json()
    const p = propData.PropertyTable.Properties[0]
    const selectedSmiles = p.ConnectivitySMILES || p.CanonicalSMILES || p.IsomericSMILES
    const casList = await fetchCASByCID(cid)

    return { ...p, cid, selectedSmiles, casList }
  }

  const loadFromPubChem = async (q) => {
    const p = await fetchPubChemByName(q)
    await ketcher.setMolecule(p.selectedSmiles)

    setSmiles(p.selectedSmiles)
    setMolfile('')
    setInfo(
`PubChem CID: ${p.cid}
CAS RN: ${p.casList?.[0] ?? 'N/A'}
CAS RN Candidates: ${p.casList?.length ? p.casList.join(', ') : 'N/A'}
Formula: ${p.MolecularFormula ?? 'N/A'}
Molecular Weight: ${p.MolecularWeight ?? 'N/A'}
SMILES: ${p.selectedSmiles}
IUPAC Name: ${p.IUPACName ?? 'N/A'}`
    )
    setStatus('Loaded from PubChem')
    addToHistory({
      smiles: p.selectedSmiles,
      name: p.IUPACName || query,
      cas: p.casList?.[0] || ''
    })
  }

  const loadAsSmiles = async (q) => {
    await ketcher.setMolecule(q)
    setSmiles(q)
    setMolfile('')
    setInfo('Loaded directly as SMILES / MOL')
    setStatus('Loaded directly')
    addToHistory({
      smiles: q,
      name: '',
      cas: ''
    })
  }

  const loadMolFile = async (e) => {
    if (!ketcher) {
      setStatus('Error: Ketcher is not ready')
      return
    }
  
    const file = e.target.files?.[0]
  
    if (!file) return
  
    try {
      const text = await file.text()
  
      await ketcher.setMolecule(text)
  
      const s = await ketcher.getSmiles()
      const m = await ketcher.getMolfile()
  
      setSmiles(s)
      setMolfile(m)
      setInfo(`Loaded file: ${file.name}`)
      setStatus(`File loaded: ${file.name}`)
    } catch (err) {
      setStatus(`Error: ${err.message}`)
    }
  }

  const loadStructure = async () => {
    if (!ketcher) return setStatus('Error: Ketcher is not ready')

    const q = query.trim()
    if (!q) return setStatus('Error: 入力が空です')

    setStatus('Loading...')

    try {
      if (inputType === 'cas' || inputType === 'name') return await loadFromPubChem(q)
      if (inputType === 'smiles') return await loadAsSmiles(q)

      if (isCASNumber(q)) return await loadFromPubChem(q)

        try {
          await loadFromPubChem(q)
        } catch (e) {
          if (looksLikeSmiles(q)) {
            await loadAsSmiles(q)
          } else {
            throw new Error(`PubChemで "${q}" が見つかりませんでした`)
          }
        }
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const exportStructure = async () => {
    if (!ketcher) return setStatus('Error: Ketcher is not ready')
  
    try {
      const s = await ketcher.getSmiles()
      const m = await ketcher.getMolfile()
  
      setSmiles(s)
      setMolfile(m)
  
      addToHistory({
        smiles: s,
        name: query,
        cas: ''
      })
  
      setStatus('Exported')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const cleanStructure = async () => {
    if (!ketcher) {
      setStatus('Error: Ketcher is not ready')
      return
    }
  
    try {
      if (typeof ketcher.layout === 'function') {
        await ketcher.layout()
      } else if (typeof ketcher.editor?.structService?.layout === 'function') {
        await ketcher.editor.structService.layout()
      } else {
        throw new Error('このKetcher環境では自動整形APIが見つかりません')
      }
  
      const s = await ketcher.getSmiles()
      const m = await ketcher.getMolfile()
  
      setSmiles(s)
      setMolfile(m)
      setStatus('Structure cleaned')
    } catch (e) {
      setStatus(`Error: 自動整形に失敗しました: ${e.message}`)
    }
  }

  const searchPubChemFromDrawn = async () => {
    if (!ketcher) return setStatus('Error: Ketcher is not ready')

    try {
      const s = await ketcher.getSmiles()
      setSmiles(s)

      const cidUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(s)}/cids/JSON`
      const cidRes = await fetch(cidUrl)
      if (!cidRes.ok) throw new Error('PubChemで一致構造が見つかりませんでした')

      const cidData = await cidRes.json()
      const cid = cidData.IdentifierList.CID[0]
      const casList = await fetchCASByCID(cid)

      let displayName = ''

      try {
        const synonymRes = await fetch(
          `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/synonyms/JSON`
        )

        const synonymData = await synonymRes.json()

        displayName =
          synonymData.InformationList?.Information?.[0]?.Synonym?.[0] || ''
      } catch (e) {
        console.warn('Synonym fetch failed', e)
      }

      const propUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/property/MolecularFormula,MolecularWeight,CanonicalSMILES,IsomericSMILES,IUPACName/JSON`
      const propRes = await fetch(propUrl)
      if (!propRes.ok) throw new Error('PubChem情報が取得できませんでした')

      const propData = await propRes.json()
      const p = propData.PropertyTable.Properties[0]
      setCompoundIdentity({
        cas: casList?.[0] ?? '',
        iupac: p.IUPACName || '',
        common: displayName || p.Title || p.IUPACName || '',
      })

      setInfo(
      `PubChem CID: ${cid}
      CAS RN: ${casList?.[0] ?? 'N/A'}
      CAS RN Candidates: ${casList?.length ? casList.join(', ') : 'N/A'}
      Formula: ${p.MolecularFormula ?? 'N/A'}
      Molecular Weight: ${p.MolecularWeight ?? 'N/A'}
      SMILES: ${s}
      IUPAC Name: ${p.IUPACName ?? 'N/A'}`
      )

      setStatus('PubChem information acquired')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const analyzeWithBackend = async () => {
    if (!ketcher) {
      setStatus('Error: Ketcher is not ready')
      return
    }
  
    try {
      const s = await ketcher.getSmiles()
      setSmiles(s)
  
      setStatus('Sending to backend...')
  
      const res = await fetch('http://127.0.0.1:8000/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          smiles: s
        })
      })
  
      if (!res.ok) {
        throw new Error(`Backend error: ${res.status}`)
      }
  
      const data = await res.json()
  
      setInfo(
        `Molecular Report
        
        Input SMILES: ${data.input_smiles}
        
        Formula: ${data.formula}
        MW: ${data.molecular_weight}
        LogP: ${data.logp}
        TPSA: ${data.tpsa}

        HBD: ${data.hbd}
        HBA: ${data.hba}

        Rotatable Bonds: ${data.rotatable_bonds}
        Heavy Atoms: ${data.heavy_atoms}

        Ring Count: ${data.ring_count}
        Aromatic Rings: ${data.aromatic_rings}
        
        FractionCSP3: ${data.fraction_csp3}

        Hetero Atoms: ${data.hetero_atoms}
        OH/NH Count: ${data.oh_nh_count}

        Atom Count: ${data.atom_count}

        Aromatic Fraction: ${data.aromatic_fraction}

        Functional Groups:
       - Aromatic Ring: ${data.functional_groups?.aromatic_ring}
       - Ether: ${data.functional_groups?.ether}
       - Alcohol: ${data.functional_groups?.alcohol}
       - Carbonyl: ${data.functional_groups?.carbonyl}
       - Ester: ${data.functional_groups?.ester}
       - Amide: ${data.functional_groups?.amide}
       - Amine: ${data.functional_groups?.amine}
       - Carboxylic Acid: ${data.functional_groups?.carboxylic_acid}
       - Halogen: ${data.functional_groups?.halogen}
       - Nitrile: ${data.functional_groups?.nitrile}
       - Sulfone/Sulfoxide: ${data.functional_groups?.sulfone_sulfoxide}

       Pseudo-HSP:
       δD*: ${data.pseudo_hsp?.delta_d_star}
       δP*: ${data.pseudo_hsp?.delta_p_star}
       δH*: ${data.pseudo_hsp?.delta_h_star}
       δTotal*: ${data.pseudo_hsp?.delta_total_star}

       Anchor-corrected HSP:
       δD(anchor): ${data.anchor_corrected_hsp?.delta_d_anchor}
       δP(anchor): ${data.anchor_corrected_hsp?.delta_p_anchor}
       δH(anchor): ${data.anchor_corrected_hsp?.delta_h_anchor}
       δTotal(anchor): ${data.anchor_corrected_hsp?.delta_total_anchor}

       Functional-corrected HSP:
       δD(final): ${data.final_hsp?.delta_d_final}
       δP(final): ${data.final_hsp?.delta_p_final}
       δH(final): ${data.final_hsp?.delta_h_final}
       δTotal(final): ${data.final_hsp?.delta_total_final}

       Correction Notes:
       ${data.final_hsp?.correction_notes?.join('\n') || 'none'}

       Nearest Solvent Anchors:
       ${data.nearest_solvent_anchors?.map((s) =>
       `- ${s.name}: Ra=${s.ra} (${s.delta_d}, ${s.delta_p}, ${s.delta_h})`
       ).join('\n') || 'N/A'}

       Scores:
       Dispersion: ${data.pseudo_hsp?.dispersion_score}
       Polar: ${data.pseudo_hsp?.polar_score}
       Hydrogen Bond: ${data.pseudo_hsp?.hydrogen_bond_score}

       Reliability: ${data.pseudo_hsp?.reliability}
       Reason: ${data.pseudo_hsp?.reliability_reasons?.join(', ') || 'standard low-molecular structure'}

       Contributors:
       D: ${data.pseudo_hsp?.contributors?.dispersion?.join(', ') || 'none'}
       P: ${data.pseudo_hsp?.contributors?.polar?.join(', ') || 'none'}
       H: ${data.pseudo_hsp?.contributors?.hydrogen_bond?.join(', ') || 'none'}

        Status: ${data.status}`
        )
      setStatus('Backend analyze completed')
    } catch (e) {
      setStatus(`Error: backend接続に失敗しました: ${e.message}`)
    }
  }

  const analyzeStructure = async () => {
    try {
      setStatus('Analyzing structure...')
  
      await searchPubChemFromDrawn()
      await analyzeWithBackend()
  
      setStatus('Structure analysis completed')
    } catch (e) {
      console.error(e)
      setStatus(`Error: analysis failed: ${e.message}`)
    }
  }

  const saveSvgTransparent = () => {
    try {
      const svgText = makeBlackTransparentSvg()
      downloadText('structure_black_transparent.svg', svgText, 'image/svg+xml')
      setStatus('SVG saved')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const savePngTransparent = () => {
    try {
      const svgText = makeBlackTransparentSvg()
      svgToPngDownload(svgText, 'structure_black_transparent.png', true, pngScale)
      setStatus('PNG transparent saved')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const savePngWhite = () => {
    try {
      const svgText = makeBlackTransparentSvg()
      svgToPngDownload(svgText, 'structure_black_white.png', false, pngScale)
      setStatus('PNG white saved')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const copySvgToClipboard = async () => {
    try {
      const svgText = makeBlackTransparentSvg()
      await navigator.clipboard.writeText(svgText)
      setStatus('SVG copied to clipboard')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const copyPngTransparentToClipboard = async () => {
    try {
      const svgText = makeBlackTransparentSvg()
      const pngBlob = await svgTextToPngBlob(svgText, true, pngScale)

      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': pngBlob
        })
      ])

      setStatus('PNG transparent copied to clipboard')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const copyPngWhiteToClipboard = async () => {
    try {
      const svgText = makeBlackTransparentSvg()
      const pngBlob = await svgTextToPngBlob(svgText, false, pngScale)

      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': pngBlob
        })
      ])

      setStatus('PNG white copied to clipboard')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
    }
  }

  const affinitySummary = generateAffinitySummary(info)

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      <div className="app-toolbar">
        <div className="brand-block">
          <div className="brand-mark">M</div>
          <div>
            <div className="brand-name">Molvex</div>
            <div className="brand-subtitle">Molecular Research Platform</div>
          </div>
        </div>
                <div className="toolbar-group toolbar-input" data-label="Input">
          <select
            value={inputType}
            onChange={(e) => setInputType(e.target.value)}
            style={{ padding: '8px' }}
          >
            <option value="auto">Auto Detect</option>
            <option value="cas">CAS RN</option>
            <option value="name">Compound Name</option>
            <option value="smiles">SMILES</option>
          </select>
  
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="CAS RN / Compound name / SMILES"
            style={{ width: '420px', padding: '8px' }}
          />
  
          <button onClick={loadStructure} className="primary-button">Load</button>
        </div>
  
        <div className="toolbar-group toolbar-structure" data-label="Structure">
          <label className="file-button">
            Import MOL/SDF
            <input
              type="file"
              accept=".mol,.sdf,.rxn"
              onChange={loadMolFile}
              style={{ display: 'none' }}
            />
          </label>
  
          <button onClick={exportStructure}>Export MOL</button>
          <button onClick={cleanStructure}>Clean</button>
        </div>
  
        <div className="toolbar-group toolbar-analyze" data-label="Analyze">
        <button
          className="primary-button analyze-button"
          onClick={analyzeStructure}
        >
          Analyze Structure
        </button>
        </div>
  
        <div className="toolbar-group toolbar-export" data-label="Export">
          <div className="dropdown-wrap">
            <button
              className="dropdown-button"
              onClick={() => setOpenMenu(openMenu === 'export' ? null : 'export')}
            >
              Export ▾
            </button>

            {openMenu === 'export' && (
              <div className="dropdown-menu">
                <button
                  onClick={() => {
                    saveSvgTransparent()
                    setOpenMenu(null)
                  }}
                >
                  SVG
                </button>

                <button
                  onClick={() => {
                    savePngTransparent()
                    setOpenMenu(null)
                  }}
                >
                  PNG Transparent
                </button>

                <button
                  onClick={() => {
                    savePngWhite()
                    setOpenMenu(null)
                  }}
                >
                  PNG White Background
                </button>
              </div>
            )}
          </div>
        </div>
  
        <div className="toolbar-group toolbar-copy" data-label="Copy">
          <div className="dropdown-wrap">
            <button
              className="dropdown-button"
              onClick={() => setOpenMenu(openMenu === 'copy' ? null : 'copy')}
            >
              Copy ▾
            </button>

            {openMenu === 'copy' && (
              <div className="dropdown-menu">
                <button
                  onClick={() => {
                    copySvgToClipboard()
                    setOpenMenu(null)
                  }}
                >
                  SVG
                </button>

                <button
                  onClick={() => {
                    copyPngTransparentToClipboard()
                    setOpenMenu(null)
                  }}
                >
                  PNG Transparent
                </button>

                <button
                  onClick={() => {
                    copyPngWhiteToClipboard()
                    setOpenMenu(null)
                  }}
                >
                  PNG White Background
                </button>
              </div>
            )}
          </div>
        </div>
  
        <div className="toolbar-group toolbar-scale" data-label="Scale">
          <span className="toolbar-label">
            Scale
          </span>
          <select
            value={pngScale}
            onChange={(e) => setPngScale(Number(e.target.value))}
            style={{ padding: '4px' }}
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={3}>3x</option>
            <option value={4}>4x</option>
            <option value={6}>6x</option>
            <option value={8}>8x</option>
          </select>
        </div>

        <div className="shortcut-wrap">
          <button
            className="shortcut-button"
            onClick={() => setShowShortcuts((v) => !v)}
          >
            ⌘ Shortcuts
          </button>

          {showShortcuts && (
            <div className="shortcut-popup">
              <div className="shortcut-popup-title">Keyboard Shortcuts</div>

              <div className="shortcut-row">
                <kbd>Ctrl+Enter</kbd>
                <span>Load Structure</span>
              </div>

              <div className="shortcut-row">
                <kbd>Ctrl+E</kbd>
                <span>Export MOL</span>
              </div>

              <div className="shortcut-row">
                <kbd>Ctrl+K</kbd>
                <span>Clean Structure</span>
              </div>

              <div className="shortcut-row">
                <kbd>Ctrl+Shift+C</kbd>
                <span>Copy PNG</span>
              </div>

              <div className="shortcut-row">
                <kbd>Ctrl+S</kbd>
                <span>Save SVG</span>
              </div>

              <div className="shortcut-popup-note">
                Drag & drop MOL/SDF files onto the canvas
              </div>
            </div>
          )}
        </div>

        <span className={status.startsWith('Error') ? 'status-pill error' : 'status-pill'}>
          {status}
        </span>
      </div>
  
      <div className="workspace">

        {/* LEFT SIDEBAR */}
        <aside className="left-sidebar">

          <div className="side-card">
            <div className="side-card-title">
              Recent History
            </div>

            <div className="history-chips">
            {history.map((item, index) => (
              <button
                key={`${item.smiles || item.name || item.cas}-${index}`}
                className="history-chip"
                onClick={() => loadFromHistory(item)}
                title={`${item.name || 'No name'}\n${item.cas || ''}\n${item.smiles || ''}`}
              >
                {item.cas || item.name || item.smiles || 'Unknown'}
              </button>
            ))}
            </div>
          </div>

          <div className="side-card">
            <div className="side-card-title">
              SMILES
            </div>

            <textarea
              value={smiles}
              readOnly
              className="side-textarea"
            />
          </div>

          <div className="side-card">
            <div className="side-card-title">
              MOL Output
            </div>

            <textarea
              value={molfile}
              readOnly
              className="side-textarea"
            />
          </div>

        </aside>

       {/* CENTER */}
       <div className="editor-area molvex-editor-area">
        <Editor
          staticResourcesUrl=""
          structServiceProvider={structServiceProvider}
          onInit={onEditorInit}
          errorHandler={(message) => console.error(message)}
        />
       </div>

        {/* RIGHT */}
        <aside className="analysis-sidebar molvex-report-sidebar-safe">

        <div className="analysis-panel-pro analysis-panel molvex-report-safe molvex-report-compact">
          <div className="analysis-panel-header">
            <div>
              <div className="analysis-panel-title">Molecular Report</div>
              <div className="compound-profile-card">
                <div className="compound-profile-top">
                  <div>
                    <div className="compound-eyebrow">Compound Profile</div>
                    <div className="compound-title">
                      {compoundIdentity.common || compoundIdentity.iupac || 'Unknown compound'}
                    </div>
                  </div>

                  <div className="compound-status-dot" />
                </div>

                <div className="compound-meta-grid">
                  <div className="compound-meta-item">
                    <span>CAS RN</span>
                    <strong>{compoundIdentity.cas || '-'}</strong>
                  </div>

                  <div className="compound-meta-item">
                    <span>IUPAC</span>
                    <strong>{compoundIdentity.iupac || '-'}</strong>
                  </div>
                </div>
              </div>
              <div className="analysis-panel-subtitle">
                Descriptors / HSP / affinity estimate
              </div>
            </div>

            <span className="analysis-badge">
              {status.startsWith('Error') ? 'Error' : 'Ready'}
            </span>
          </div>

          <div className="analysis-panel-body">
            <div className="analysis-fixed-section">

              <div className="compact-kpi-list">
                <div className="compact-kpi-row">
                  <span>Formula</span>
                  <strong>{extractInfoValue(info, 'Formula') || '-'}</strong>
                </div>
                <div className="compact-kpi-row">
                  <span>MW</span>
                  <strong>{extractInfoValue(info, 'MW') || '-'}</strong>
                </div>
                <div className="compact-kpi-row">
                  <span>LogP</span>
                  <strong>{extractInfoValue(info, 'LogP') || '-'}</strong>
                </div>
                <div className="compact-kpi-row">
                  <span>TPSA</span>
                  <strong>{extractInfoValue(info, 'TPSA') || '-'}</strong>
                </div>
              </div>

              <div className="section-title">HSP Estimate</div>

              <div className="compact-hsp-bar">
                <div>
                  <span>δD</span>
                  <strong>{extractInfoValue(info, 'δD(final)') || extractInfoValue(info, 'δD(anchor)') || '-'}</strong>
                </div>
                <div>
                  <span>δP</span>
                  <strong>{extractInfoValue(info, 'δP(final)') || extractInfoValue(info, 'δP(anchor)') || '-'}</strong>
                </div>
                <div>
                  <span>δH</span>
                  <strong>{extractInfoValue(info, 'δH(final)') || extractInfoValue(info, 'δH(anchor)') || '-'}</strong>
                </div>
                <div className="total hsp-primary">
                  <span>δT</span>
                  <strong>{extractInfoValue(info, 'δTotal(final)') || extractInfoValue(info, 'δTotal(anchor)') || '-'}</strong>
                </div>
              </div>

            </div>
            
            <div className="affinity-summary-card">

              <div className="affinity-summary-header">
                Affinity Summary
              </div>

              <div className="affinity-summary-grid">

                <div className="affinity-item">
                  <span>Class</span>
                  <strong>{affinitySummary.solventClass}</strong>
                </div>

                <div className="affinity-item">
                  <span>Polarity</span>
                  <strong>{affinitySummary.polarity}</strong>
                </div>

                <div className="affinity-item">
                  <span>Hydrogen Bonding</span>
                  <strong>{affinitySummary.hydrogenBonding}</strong>
                </div>

                <div className="affinity-item">
                  <span>Recommended Family</span>
                  <strong>{affinitySummary.recommendation}</strong>
                </div>

                <div className="affinity-item">
                  <span>Confidence</span>
                  <strong>{affinitySummary.confidence}</strong>
                </div>

              </div>

            </div>

            <div className="raw-report-collapse">

              <button
                className="raw-report-toggle"
                onClick={() => setRawReportOpen(!rawReportOpen)}
              >
                <span>
                  {rawReportOpen ? '▼' : '▶'}
                </span>

                Raw Technical Report
              </button>

              {rawReportOpen && (
                <div className="analysis-scroll-section raw-report">
                  <pre>{info || 'No backend result yet.'}</pre>
                </div>
              )}

            </div>
          </div>
        </div>

        </aside>

      </div>
    </div>
  )
}

export default App