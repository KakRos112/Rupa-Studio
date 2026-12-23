const {chromium}=require('playwright-core');
(async()=>{const b=await chromium.launch({channel:'chrome'});try{
const p=await b.newPage();p.setDefaultTimeout(8000);await p.goto('http://127.0.0.1:3211');await p.click('#historyBtn');await p.click('#list button');await p.waitForSelector('#prompt.full');await p.waitForFunction(()=>document.querySelector('#preview').naturalWidth>0);console.log(await p.locator('#preview').evaluate(e=>[e.naturalWidth,e.naturalHeight]),await p.locator('#status').innerText());await p.screenshot({path:'data/demo.png'})
}finally{await b.close()}})()
