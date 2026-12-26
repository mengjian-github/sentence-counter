import { chromium } from 'playwright';
const b = await chromium.launch();
const p = await b.newPage();
const errs = [];
p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE:'+m.text()); });
p.on('pageerror', e => errs.push('PAGEERROR:'+e.message));
await p.goto('http://localhost:4177/', { waitUntil: 'networkidle' });
const info = await p.evaluate(() => {
  const panel = document.querySelector('#sc-tool');
  const btn = document.querySelector('#sc-run');
  const ta = document.querySelector('textarea');
  const out = document.querySelector('[data-tool-output]');
  return {
    panelTag: panel?.tagName, panelCap: panel?.getAttribute('data-capability'),
    panelState: panel?.getAttribute('data-state'),
    btn: btn ? { text: btn.textContent, disabled: btn.disabled, visible: !!(btn.offsetWidth||btn.offsetHeight) } : null,
    ta: ta ? { id: ta.id, value: JSON.stringify(ta.value) } : null,
    out: out ? { attr: out.getAttribute('data-tool-output'), text: out.textContent } : null,
    bodyTextHasZero: document.body.innerText.includes('0'),
  };
});
console.log('INFO', JSON.stringify(info, null, 2));
await p.fill('#sc-textarea', ' ');
const before = await p.evaluate(() => {
  const btn = document.querySelector('#sc-run');
  return { disabled: btn?.disabled, text: btn?.textContent };
});
console.log('BEFORE_PRESS', JSON.stringify(before));
try { await p.click('#sc-run', { timeout: 3000 }); console.log('CLICK_OK'); }
catch (e) { console.log('CLICK_FAIL', e.message.split('\n')[0]); }
await p.waitForTimeout(700);
const after = await p.evaluate(() => {
  const panel = document.querySelector('#sc-tool');
  const btn = document.querySelector('#sc-run');
  const out = document.querySelector('[data-tool-output]');
  return {
    panelState: panel?.getAttribute('data-state'),
    btnDisabled: btn?.disabled,
    outText: out?.textContent,
    bodyHasZero: document.body.innerText.includes('0'),
  };
});
console.log('AFTER_PRESS', JSON.stringify(after, null, 2));
console.log('ERRORS', JSON.stringify(errs));
await b.close();
