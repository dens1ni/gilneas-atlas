import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('council_fixture', Path(__file__).with_name('test_council_influence_ui.py'))
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)

class CouncilHouseUI(fixture.CouncilInfluenceUI):
    def test_real_bootstrap_house_save_reload(self):
        self.page.unroute('**/assets/js/app.mjs')
        self.page.goto(f'http://127.0.0.1:{self.server.server_port}/index.html', wait_until='networkidle')
        self.page.wait_for_function('window.gilneasApp?.ready', timeout=30000)
        self.page.locator('#editor-open').click()
        self.page.locator('label:has(#editing-enabled)').click()
        self.page.locator('[data-close="editor"]').click()
        self.page.locator('#council-open').click()
        self.assertEqual(self.page.locator('#council-filter-kind').count(), 0)
        rows = self.page.locator('.council-member')
        self.assertGreater(rows.count(), 0)
        self.assertEqual(self.page.locator('.council-person-list').count(), 0)
        row = rows.first
        member_id = row.get_attribute('data-member-id')
        old = self.page.evaluate('(id) => window.gilneasApp.getData().royalCouncil.members.find(m=>m.id===id).influence.party', member_id)
        row.locator('[data-council-edit]').click()
        self.page.locator('#council-person-party-influence').fill(str(99 if old != 99 else 98))
        self.page.locator('#council-member-reason').fill('Native bootstrap test')
        self.page.locator('#council-save').click()
        self.page.locator('#council-tab-history').click()
        self.assertIn('Native bootstrap test', self.page.locator('#council-history').inner_text())
        self.page.reload(wait_until='networkidle')
        self.page.wait_for_function('window.gilneasApp?.ready', timeout=30000)
        self.page.locator('#council-open').click()
        self.page.locator('#council-tab-history').click()
        self.assertIn('Native bootstrap test', self.page.locator('#council-history').inner_text())
        self.assertEqual(self.page.locator('[data-history-edit]:visible').count(), 0)

    def test_houses_history_and_edit_gate(self):
        data = fixture.snapshot()
        data['royalCouncil']['influence'] = {'royalists': 250, 'internationalists': 50}
        data['royalCouncil']['members'][3]['influence'] = {'party': 30, 'kingdom': 20}
        self.boot(data)
        self.assertEqual(self.page.locator('#council-filter-kind').count(), 0)
        self.assertEqual(self.row_ids('.council-rosters'), ['royal-house', 'old-royal-house', 'intl-house', 'old-intl-house', 'neutral-house'])
        self.page.locator('[data-council-edit="royal-house"]').click()
        self.page.locator('#council-person-party-influence').fill('44')
        self.page.locator('#council-member-reason').fill('House gained standing')
        self.page.locator('#council-save').click()
        self.assertEqual(self.data()['royalCouncil']['members'][3]['influence']['party'], 44)
        self.page.locator('#council-tab-history').click()
        self.assertIn('House gained standing', self.page.locator('#council-history').inner_text())
        self.assertIn('30', self.page.locator('#council-history').inner_text())
        self.assertIn('44', self.page.locator('#council-history').inner_text())
        self.page.locator('[data-history-edit]').first.click()
        self.page.locator('#council-history-reason').fill('Corrected reason')
        self.page.locator('#council-history-save').click()
        self.assertEqual(self.data()['royalCouncil']['history'][0]['reason'], 'Corrected reason')
        self.page.evaluate("window.__council.editingEnabled=false; window.dispatchEvent(new CustomEvent('gilneas-edit-mode-changed',{detail:{enabled:false}}))")
        self.assertEqual(self.page.locator('[data-history-edit]:visible').count(), 0)
        self.assertEqual(self.data()['royalCouncil']['members'][0], data['royalCouncil']['members'][0])

    def test_inactive_houses_pool_history_and_cancel(self):
        data = fixture.snapshot()
        data['royalCouncil']['influence'] = {'royalists': 250, 'internationalists': 50}
        self.boot(data)
        self.assertEqual(self.page.locator('[data-member-id="old-royal-house"]').count(), 1)
        self.assertEqual(self.page.locator('[data-member-id="old-royal-person-a"]').count(), 0)
        self.page.locator('#council-filter-party').select_option('royalists')
        self.assertEqual(self.page.locator('[data-member-id="intl-house"]').count(), 0)
        self.page.locator('#council-influence-edit').click()
        self.page.locator('#council-royalist-points').fill('240')
        self.page.locator('#council-influence-save').click()
        self.assertIn('причин', self.page.locator('#council-influence-error').inner_text().lower())
        self.assertEqual(self.data()['royalCouncil']['influence']['royalists'], 250)
        self.page.locator('#council-pool-reason').fill('Spent points')
        self.page.locator('#council-influence-save').click()
        self.assertEqual(self.data()['royalCouncil']['influence']['royalists'], 240)
        self.page.locator('#council-tab-history').click()
        self.assertIn('Spent points', self.page.locator('#council-history').inner_text())
        self.page.locator('[data-history-edit]').click()
        self.page.locator('#council-history-reason').fill('unsaved')
        self.page.evaluate("window.__council.editingEnabled=false; window.dispatchEvent(new CustomEvent('gilneas-edit-mode-changed',{detail:{enabled:false}}))")
        self.assertTrue(self.page.locator('#council-history-form').is_hidden())
        self.assertEqual(self.data()['royalCouncil']['history'][0]['reason'], 'Spent points')

if __name__ == '__main__':
    unittest.main()
