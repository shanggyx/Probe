'use strict'

module.exports=async function isolateWindow(app){
  // Electron can center a frameless window despite --window-position.
  if(process.env.PROBE_TEST_BACKGROUND==='1')await app.evaluate(({BrowserWindow,screen})=>{
    const win=BrowserWindow.getAllWindows()[0]
    const left=Math.min(...screen.getAllDisplays().map(d=>d.bounds.x))
    win.setPosition(left-win.getBounds().width-100,0)
    const bounds=win.getBounds()
    if(bounds.x+bounds.width>left)throw Error('测试窗口没有移出工作区')
  })
}
