"""Real-bootstrap regression for live linked leaders in the location registry."""
import functools
import http.server
import threading
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

class RulerRegistry(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.p = sync_playwright().start()
        cls.browser = cls.p.chromium.launch(executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args=['--disable-background-timer-throttling'])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.p.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        self.page = self.browser.new_page(viewport={'width': 1440, 'height': 1000})
        self.errors = []
        self.page.on('pageerror', lambda error: self.errors.append(str(error)))
        self.page.on('console', lambda msg: self.errors.append(msg.text) if msg.type == 'error' else None)
        self.page.on('response', lambda response: self.errors.append(f'{response.status} {response.url}') if response.status >= 400 else None)
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/')
        self.page.wait_for_function('window.gilneasApp?.ready', timeout=60000)
        self.page.locator('#editor-open').click()
        self.page.locator('label:has(#editing-enabled)').click()
        self.page.locator('[data-close="editor"]').click()
        self.page.evaluate('''() => {
          const app = window.gilneasApp, data = app.getData();
          const faction = data.factions.find(f => f.id === 'silverlaine');
          faction.ruler = '';
          data.nobles.find(n => n.id === faction.leaderId).name = 'Реестровый тестовый правитель';
          app.replaceData(data);
        }''')

    def tearDown(self):
        self.page.close()

    def test_junior_heading_uses_current_linked_noble_even_without_legacy_ruler(self):
        summary = self.page.locator('.faction-tree[data-faction-id="silverlaine"] > summary')
        self.assertEqual(summary.locator('.group-name').text_content(), 'Реестровый тестовый правитель')
        self.assertEqual(summary.locator('.group-house-name').text_content(), self.page.evaluate("window.gilneasApp.getData().factions.find(f => f.id === 'silverlaine').name"))
        self.page.evaluate('''() => {
          const app = window.gilneasApp, data = app.getData();
          const faction = data.factions.find(f => f.id === 'silverlaine');
          faction.leaderId = 'noble-elena-frauli';
          app.replaceData(data);
        }''')
        self.assertEqual(summary.locator('.group-name').text_content(), self.page.evaluate("window.gilneasApp.getData().nobles.find(n => n.id === 'noble-elena-frauli').name"))
        self.page.evaluate('''() => {
          const app = window.gilneasApp, data = app.getData();
          const faction = data.factions.find(f => f.id === 'silverlaine');
          faction.leaderId = null;
          faction.ruler = 'Прежний правитель';
          app.replaceData(data);
        }''')
        self.assertEqual(summary.locator('.group-name').text_content(), 'Прежний правитель')
        self.assertEqual(self.errors, [])

    def test_location_search_tracks_live_linked_noble_name(self):
        self.page.locator('#search').fill('Реестровый тестовый правитель')
        self.assertEqual(self.page.locator('.location-row[data-location-id="pyrewood"]').count(), 1)
        self.page.evaluate('''() => {
          const app = window.gilneasApp, data = app.getData();
          const faction = data.factions.find(f => f.id === 'silverlaine');
          faction.leaderId = 'noble-elena-frauli';
          app.replaceData(data);
        }''')
        self.assertEqual(self.page.locator('.location-row[data-location-id="pyrewood"]').count(), 0)
        leader = self.page.evaluate("window.gilneasApp.getData().nobles.find(n => n.id === 'noble-elena-frauli').name")
        self.page.locator('#search').fill(leader)
        self.assertEqual(self.page.locator('.location-row[data-location-id="pyrewood"]').count(), 1)
        self.page.evaluate('''() => {
          const app = window.gilneasApp, data = app.getData();
          const faction = data.factions.find(f => f.id === 'silverlaine');
          faction.leaderId = null;
          faction.ruler = 'Прежний правитель';
          app.replaceData(data);
        }''')
        self.page.locator('#search').fill('Прежний правитель')
        self.assertEqual(self.page.locator('.location-row[data-location-id="pyrewood"]').count(), 1)
        self.assertEqual(self.errors, [])

if __name__ == '__main__':
    unittest.main()
