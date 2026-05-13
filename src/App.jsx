import { useState } from 'react'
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

function App() {
  const [ketcher, setKetcher] = useState(null)
  const [query, setQuery] = useState('N-cyclohexylmaleimide')
  const [inputType, setInputType] = useState('auto')
  const [smiles, setSmiles] = useState('')
  const [molfile, setMolfile] = useState('')
  const [info, setInfo] = useState('')
  const [status, setStatus] = useState('Ketcher loading...')
  const [pngScale, setPngScale] = useState(3)

  const onEditorInit = (editor) => {
    setKetcher(editor)
    window.ketcher = editor
    setStatus('Ketcher ready')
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
  }

  const loadAsSmiles = async (q) => {
    await ketcher.setMolecule(q)
    setSmiles(q)
    setMolfile('')
    setInfo('Loaded directly as SMILES / MOL')
    setStatus('Loaded directly')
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
      } catch {
        await loadAsSmiles(q)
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
      setStatus('Exported')
    } catch (e) {
      setStatus(`Error: ${e.message}`)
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

      const propUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/property/MolecularFormula,MolecularWeight,CanonicalSMILES,IsomericSMILES,IUPACName/JSON`
      const propRes = await fetch(propUrl)
      if (!propRes.ok) throw new Error('PubChem情報が取得できませんでした')

      const propData = await propRes.json()
      const p = propData.PropertyTable.Properties[0]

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

  return (
    <div style={{ height: '100vh', width: '100vw', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '10px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={inputType} onChange={(e) => setInputType(e.target.value)} style={{ padding: '8px' }}>
          <option value="auto">自動判定</option>
          <option value="cas">CAS番号</option>
          <option value="name">化合物名</option>
          <option value="smiles">SMILES</option>
        </select>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="CAS番号 / 化合物名 / SMILES"
          style={{ width: '420px', padding: '8px' }}
        />

        <button onClick={loadStructure}>構造を読み込み</button>
        <button onClick={exportStructure}>描いた構造を出力</button>
        <button onClick={searchPubChemFromDrawn}>PubChem検索</button>

        <button onClick={saveSvgTransparent}>黒色・透明SVG保存</button>
        <button onClick={savePngTransparent}>黒色・透明PNG保存</button>
        <button onClick={savePngWhite}>黒色・白背景PNG保存</button>

        <button onClick={copySvgToClipboard}>SVGコピー</button>
        <button onClick={copyPngTransparentToClipboard}>透明PNGコピー</button>
        <button onClick={copyPngWhiteToClipboard}>白背景PNGコピー</button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>PNG倍率</span>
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

        <span style={{ marginLeft: '12px', color: status.startsWith('Error') ? 'red' : 'black' }}>
          {status}
        </span>
      </div>

      <div style={{ flex: 1, minHeight: 0 }}>
        <Editor
          staticResourcesUrl=""
          structServiceProvider={structServiceProvider}
          onInit={onEditorInit}
          errorHandler={(message) => console.error(message)}
        />
      </div>

      <div style={{ padding: '10px', display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
        <textarea value={smiles} readOnly placeholder="SMILES出力" style={{ height: '110px' }} />
        <textarea value={molfile} readOnly placeholder="MOL出力" style={{ height: '110px' }} />
        <textarea value={info} readOnly placeholder="PubChem情報 / CAS RN" style={{ height: '110px' }} />
      </div>
    </div>
  )
}

export default App