// CI-only packages live in a temporary directory outside the application.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const axe = require('axe-core')
const fs = require('node:fs/promises')

async function check(browser, width) {
  const page = await browser.newPage({viewport:{width,height:900}})
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(7000)
  const button = name => page.getByRole('button',{name,exact:true})
  const dialog = page.getByRole('dialog')
  const close = () => button('Close dialog').click()
  const go = name => page.getByRole('navigation').getByRole('link',{name}).click()
  const violations = []
  async function audit(view) {
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),view+' overflows')
    const issues=await page.evaluate(async()=>{
      const report=await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})
      return report.violations.map(v=>({rule:v.id,nodes:v.nodes.slice(0,4).map(n=>[n.target,n.failureSummary])}))
    })
    if(issues.length)violations.push({view,issues})
  }
  await page.addInitScript({content:axe.source})
  await page.goto('http://127.0.0.1:8080/')
  await page.getByRole('heading',{name:'Operations overview'}).waitFor()
  await page.screenshot({path:'reports/overview-'+width+'.png',fullPage:true})
  await audit('operations')
  await button('Ask Relay').click()
  await button('What if Musi Bridge closes?').click()
  assert.match(await dialog.innerText(),/18 min → 24 min/)
  await page.keyboard.press('Escape')
  await button('Scenario').click()
  await button('Close Musi Bridge').click()
  await button('R-01').click()
  assert.match(await dialog.innerText(),/24 min remaining/)
  await close()
  await page.reload()
  await button('R-01').click()
  assert.match(await dialog.innerText(),/High crossing/)
  await close()
  await button('New request').click()
  await audit('new request')
  await page.getByLabel('Quantity (units)').fill('500')
  await page.getByLabel('Supply',{exact:true}).selectOption('Medical')
  await page.getByLabel('Priority').selectOption('Critical')
  await button('Create and dispatch').click()
  await go('Requests')
  await button('RQ-105').waitFor()
  await audit('requests')
  await go('Resources')
  await audit('resources')
  await button('Restock').click()
  await page.getByLabel('Supply',{exact:true}).selectOption('Medical')
  await page.getByLabel('Quantity (units)').fill('350')
  await button('Receive stock').click()
  await go('Activity')
  await audit('activity')
  await button('Reset exercise').click()
  await dialog.getByRole('button',{name:'Reset exercise'}).click()
  await button('R-01').click()
  assert.match(await dialog.innerText(),/18 min remaining/)
  await page.close()
  assert.deepEqual(errors,[])
  assert.deepEqual(violations,[])
  console.log('Browser flow and automated accessibility checks passed at',width)
}
async function main(){
  await fs.mkdir('reports',{recursive:true})
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const results=await Promise.allSettled([390,1440].map(w=>check(browser,w)))
    for(const result of results)if(result.status==='rejected'){
      console.error(result.reason)
      process.exitCode=1
    }
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
