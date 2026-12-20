// 临时端到端验证用：假 OneBot（HTTP 3998 + WS 3999）。用完删。
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'

const LOG = 'E:/DSH/whale/scripts/_fake-onebot.json'
const state = { sent: [], receivedEvents: 0, startedAt: Date.now() }
function flush() { try { fs.writeFileSync(LOG, JSON.stringify(state, null, 1)) } catch {} }
flush()

// ---- HTTP API
const httpServer = http.createServer((req, res) => {
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    let json = {}
    try { json = JSON.parse(body || '{}') } catch {}
    const url = new URL(req.url, 'http://x')
    const action = url.pathname.replace(/^\//, '')
    let data = {}
    if (action === 'send_private_msg') {
      state.sent.push({ at: Date.now(), userId: json.user_id, text: json.message })
      flush()
      data = { message_id: 900000 + state.sent.length }
    } else if (action === 'get_login_info') {
      data = { user_id: 1414188005, nickname: '测试' }
    } else if (action === 'get_friend_list') {
      data = [{ user_id: 255295226, nickname: '主人' }]
    } else if (action === 'get_friend_msg_history') {
      data = { messages: [] }
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ status: 'ok', retcode: 0, data, echo: json.echo || '' }))
  })
})
httpServer.listen(3998, '127.0.0.1')

// ---- minimal WebSocket server on 3999
function wsSend(socket, text) {
  const payload = Buffer.from(text, 'utf8')
  let header
  if (payload.length < 126) { header = Buffer.from([0x81, payload.length]) }
  else if (payload.length < 65536) { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 126; header.writeUInt16BE(payload.length, 2) }
  else { header = Buffer.alloc(10); header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2) }
  socket.write(Buffer.concat([header, payload]))
}
const wss = http.createServer()
wss.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key']
  if (!key) { socket.destroy(); return }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
  socket.on('data', () => {}) // ignore frames (plugin never sends)
  // 2 秒后推一条主人私聊事件
  const timer = setTimeout(() => {
    const event = { post_type: 'message', message_type: 'private', sub_type: 'friend', user_id: 255295226, message: [{ type: 'text', data: { text: '在吗，今天过得怎么样' } }], raw_message: '在吗，今天过得怎么样', echo: '', time: Math.floor(Date.now() / 1000), self_id: 1414188005, message_id: 999001, sender: { user_id: 255295226, nickname: '主人' } }
    try { wsSend(socket, JSON.stringify(event)); state.receivedEvents++; flush() } catch {}
  }, 2000)
  socket.on('close', () => clearTimeout(timer))
  socket.on('error', () => {})
})
wss.listen(3999, '127.0.0.1')

setTimeout(() => { try { fs.unlinkSync(LOG) } catch {} }, 180000)
console.log('fake-onebot up')