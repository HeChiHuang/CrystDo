// 面试 UI e2e：主界面开面试 → 选文档 → 开始 → 截图 → 答一题 → 截图
const [wsUrl, out1, out2] = process.argv.slice(2)
const ws = new WebSocket(wsUrl)
let id = 1
const pending = new Map()
function send(method, params = {}) {
  const msgId = id++
  ws.send(JSON.stringify({ id: msgId, method, params }))
  return new Promise((resolve, reject) => pending.set(msgId, { resolve, reject }))
}
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result)
  }
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function ev(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.exceptionDetails) throw new Error(res.exceptionDetails.text)
  return res.result.value
}
const clickText = (text) =>
  ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => (x.textContent || '').trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true })()`)
async function shot(out) {
  await send('Page.bringToFront')
  await sleep(300)
  const { data } = await send('Page.captureScreenshot', { format: 'png' })
  ;(await import('node:fs')).writeFileSync(out, Buffer.from(data, 'base64'))
}

ws.addEventListener('open', async () => {
  try {
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Page.bringToFront')

    const opened = await clickText('模拟面试')
    await sleep(1200)
    const dialog = await ev(`document.body.innerText.includes('面试材料')`)

    const picked = await ev(`(() => {
      const boxes = [...document.querySelectorAll('input[type=checkbox]')];
      if (boxes.length === 0) return false;
      boxes[0].click();
      return true;
    })()`)
    await sleep(300)

    const started = await clickText('开始面试')
    let url = ''
    for (let i = 0; i < 40; i++) {
      await sleep(700)
      url = await ev('location.hash')
      if (url.includes('/interview/')) break
    }
    await sleep(9000)
    await shot(out1)

    const streamed = await ev(`document.body.innerText.length > 200`)

    const typed = await ev(`(() => {
      const ta = document.querySelector('textarea');
      if (!ta) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '我用倒序遍历容量，因为正序会让同一件物品被重复使用。');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`)
    await sleep(300)
    const sent = await ev(`document.querySelector('[aria-label="发送"]')?.click() ?? false`)
    await sleep(12000)
    await shot(out2)

    console.log(JSON.stringify({ opened, dialog, picked, started, url, streamed, typed, sent }, null, 2))
    process.exit(0)
  } catch (e) {
    console.error('failed:', e.message)
    process.exit(1)
  }
})
setTimeout(() => process.exit(1), 90000)
