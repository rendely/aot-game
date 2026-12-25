import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'

const read = file => readFile(file, 'utf8')
// Keep direct file:// launches offline. Decode the two banks only after play.
const audio = async name => JSON.stringify((await readFile('src/audio/'+name+'.mp3')).toString('base64'))
const output = await build({
  define: {UPDRAFT_EFFECTS:await audio('effects'), UPDRAFT_SCORE:await audio('pursuit')},
  entryPoints: ['src/main.js'], bundle: true, write: false,
  format: 'iife', target: ['safari16', 'chrome105', 'firefox110'],
  minify: true, legalComments: 'inline'
})
const page = await read('src/shell.html')
const css = await read('src/game.css')
const license = await read('node_modules/three/LICENSE')
const html = page.replace('/* STYLE */', () => css)
  .replace('/* BUNDLE */', () => output.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
  .replace('<!-- CREDITS -->', () => '<!-- Three.js\n'+license+' -->')
await writeFile('index.html', html)
console.log('Built index.html (' + Math.round(Buffer.byteLength(html)/1024) + ' KiB)')
if (process.argv.includes('--serve')) {
  const port = Number(process.env.PORT || 4173)
  createServer(async (req, res) => {
    if (!['/', '/index.html'].includes(req.url.split('?')[0])) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store'})
    res.end(await read('index.html'))
  }).listen(port,'127.0.0.1', () => console.log('http://127.0.0.1:'+port))
}
