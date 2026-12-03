"""Native faction leader authoring against the real application bootstrap."""
import functools, http.server, threading, unittest
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
class FactionLeaderUI(unittest.TestCase):
 def test_assignment_live_name_unassignment_reload_and_unrelated_data(self):
  server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=str(ROOT)))
  threading.Thread(target=server.serve_forever,daemon=True).start()
  try:
   with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args=['--disable-background-timer-throttling'])
    page=browser.new_page(viewport={'width':1440,'height':1000})
    page.goto(f'http://127.0.0.1:{server.server_port}/');page.wait_for_function('window.gilneasApp?.ready',timeout=60000)
    self.assertFalse(page.locator('#editing-enabled').is_checked())
    initial=page.evaluate('''() => {const d=window.gilneasApp.getData(); window.beforeLeader=structuredClone(d); return {f:d.factions[0],n:d.nobles[0]}}''')
    page.locator('#editor-open').click();page.locator('label:has(#editing-enabled)').click();page.locator('#houses-open').click()
    page.locator('[data-house-edit]').first.click()
    page.locator('#house-leader').select_option(initial['n']['id'])
    page.locator('#house-form button[type=submit]').click()
    result=page.evaluate('''() => {const d=window.gilneasApp.getData(), b=window.beforeLeader; const f=d.factions[0], old=b.factions[0]; return {id:f.leaderId,ruler:f.ruler,oldRuler:old.ruler,other:JSON.stringify({...d,factions:b.factions})===JSON.stringify(b),otherFaction:JSON.stringify(d.factions.slice(1))===JSON.stringify(b.factions.slice(1)),grid:JSON.stringify(d.territoryGrid)===JSON.stringify(b.territoryGrid)}}''')
    self.assertEqual(result['id'],initial['n']['id']);self.assertEqual(result.get('ruler'),result.get('oldRuler'));self.assertTrue(result['other']);self.assertTrue(result['otherFaction']);self.assertTrue(result['grid'])
    self.assertIn(initial['n']['name'],page.locator('[data-house-id]').first.inner_text())
    page.reload();page.wait_for_function('window.gilneasApp?.ready',timeout=60000)
    self.assertFalse(page.locator('#editing-enabled').is_checked())
    self.assertEqual(page.evaluate('window.gilneasApp.getData().factions[0].leaderId'),initial['n']['id'])
    page.locator('#editor-open').click();page.locator('label:has(#editing-enabled)').click();page.locator('#houses-open').click()
    page.locator('[data-house-edit]').first.click();self.assertEqual(page.locator('#house-leader').input_value(),initial['n']['id'])
    page.locator('#house-leader').select_option('');page.locator('#house-form button[type=submit]').click()
    self.assertIsNone(page.evaluate('window.gilneasApp.getData().factions[0].leaderId'))
    browser.close()
  finally: server.shutdown();server.server_close()
if __name__=='__main__': unittest.main()
