"""Native registry navigation checks with the real UI and test-only records."""
import copy
import json
import unittest
from test_ui import UITest, DATA


class RoyalRegistryNavigation(UITest):
    def boot_registry(self):
        data = copy.deepcopy(DATA)
        data['factions'] = [
            {'id': 'gilneas', 'name': 'Тест Гилнеас', 'parent': None},
            *[{'id': ident, 'name': 'Тест ' + ident, 'parent': 'gilneas'} for ident in
              ['underground', 'marley', 'crowley', 'ashbury', 'harvest-witches', 'greymane',
               'evermont', 'godfrey', 'raft', 'tidesages', 'darkboar', 'hunter-order', 'walden']],
            {'id': 'frauli', 'name': 'Тест frauli', 'parent': 'ashbury'},
            {'id': 'silverlaine', 'name': 'Тест silverlaine', 'parent': 'crowley'},
        ]
        data['locations'] = [dict(DATA['locations'][0], id='fixture-' + f['id'], faction=f['id'], name='Тест ' + f['id'], capital=False) for f in data['factions']]
        data['nobles'] = [
            {'id': 'test-ashbury', 'name': 'Тест Эшбери', 'house': 'ashbury'},
            {'id': 'test-frauli', 'name': 'Тест Фраули', 'house': 'frauli'},
            {'id': 'test-crowley', 'name': 'Тест Краули', 'house': 'crowley'},
            {'id': 'test-none', 'name': 'Тест без дома', 'house': None},
        ]
        data['territories'] = []
        self.page.goto(self.url + '/index.html', wait_until='networkidle')
        self.page.evaluate('''async data => {
            window.fixtureData=data; window.fixtureSelected=null; window.calls=[];
            const {initUI}=await import('./assets/js/ui.mjs');
            window.ui=initUI({getData:()=>fixtureData,getSelectedId:()=>fixtureSelected,
              onShowNoble:id=>calls.push(['show',id]), onCreateNoble:()=>calls.push(['create'])});
        }''', data)
        self.page.wait_for_timeout(100)
        return data

    def test_order_preserves_direct_and_nested_parents(self):
        data = self.boot_registry()
        expected = ['greymane','godfrey','crowley','raft','ashbury','walden','darkboar','evermont',
                    'marley','hunter-order','harvest-witches','tidesages','underground']
        direct = self.page.locator('#location-list details[data-faction-id="gilneas"] > .faction-children > details')
        self.assertEqual(direct.evaluate_all('es=>es.map(e=>e.dataset.factionId)'), expected)
        for child, parent in [('silverlaine','crowley'),('frauli','ashbury')]:
            self.assertEqual(self.page.locator(f'#location-list details[data-faction-id="{parent}"] > .faction-children > details[data-faction-id="{child}"]').count(), 1)
        order = self.page.locator('#faction-list .faction-row').evaluate_all('es=>es.map(e=>e.dataset.factionId)')
        self.assertEqual([ident for ident in order if ident in expected], expected)
        self.assertEqual(self.page.evaluate('fixtureData'), data)
        self.assert_clean()

    def test_closed_roots_expand_even_when_hidden_descendants_remain_open(self):
        self.boot_registry()
        root = self.page.locator('#location-list > details[data-faction-id="gilneas"]')
        root.locator(':scope > summary').click()
        self.assertFalse(root.evaluate('e=>e.open'))
        self.assertGreater(self.page.locator('#location-list details[open]').count(), 0)
        self.page.wait_for_function("document.querySelector('#fold-groups').textContent==='Развернуть'")
        self.page.locator('#fold-groups').click()
        self.assertEqual(self.page.locator('#location-list details:not([open])').count(), 0)
        self.page.locator('#fold-groups').click()
        self.assertEqual(self.page.locator('#location-list details[open]').count(), 0)
        self.page.locator('#search').fill('frauli')
        self.assertGreater(self.page.locator('#location-list details[open]').count(), 0)
        self.page.locator('#search').fill('')
        self.assertEqual(self.page.locator('#location-list details[open]').count(), 0)
        self.assert_clean()

    def test_noble_filter_descendants_search_and_create_readonly_guard(self):
        data = self.boot_registry()
        raw = json.dumps(data, ensure_ascii=False, indent=2)
        self.page.evaluate('raw=>localStorage.setItem("gilneas-atlas-draft-v1",raw)', raw)
        self.page.locator('#filter-nobles').click()
        self.assertTrue(self.page.locator('#noble-create').is_hidden())
        self.page.locator('#noble-faction-filter').select_option('ashbury')
        rows = self.page.locator('#location-list .noble-row')
        self.assertEqual(set(rows.evaluate_all('es=>es.map(e=>e.dataset.nobleId)')), {'test-ashbury','test-frauli'})
        self.page.locator('#search').fill('Фраули')
        self.assertEqual(rows.evaluate_all('es=>es.map(e=>e.dataset.nobleId)'), ['test-frauli'])
        rows.first.click()
        self.assertEqual(self.page.evaluate('calls'), [['show','test-frauli']])
        self.page.locator('#search').fill('')
        self.page.locator('#noble-faction-filter').select_option('__none__')
        self.assertEqual(rows.evaluate_all('es=>es.map(e=>e.dataset.nobleId)'), ['test-none'])
        self.page.evaluate("document.body.classList.add('edit-mode');window.dispatchEvent(new Event('gilneas-edit-mode-changed'))")
        self.page.locator('#noble-create').click()
        self.assertEqual(self.page.evaluate('calls.at(-1)'), ['create'])
        self.page.evaluate("document.body.classList.remove('edit-mode');window.dispatchEvent(new Event('gilneas-edit-mode-changed'));document.querySelector('#noble-create').click()")
        self.assertTrue(self.page.locator('#noble-create').is_hidden())
        self.assertEqual(self.page.evaluate('calls.length'), 2)
        self.assertEqual(self.page.evaluate('localStorage.getItem("gilneas-atlas-draft-v1")'), raw)
        self.assertEqual(self.page.evaluate('fixtureData'), data)
        self.assert_clean()

    def test_noble_controls_remain_accessible_on_small_screens(self):
        self.boot_registry()
        self.page.evaluate("document.body.classList.add('edit-mode');window.dispatchEvent(new Event('gilneas-edit-mode-changed'))")
        for width, height in [(320, 640), (390, 844), (844, 390)]:
            with self.subTest(width=width, height=height):
                self.page.set_viewport_size({'width': width, 'height': height})
                self.page.evaluate("ui.refreshViewport();ui.setPanel('navigation',true)")
                self.page.locator('#filter-nobles').click()
                create = self.page.locator('#noble-create')
                select = self.page.locator('#noble-faction-filter')
                for control in [create, select]:
                    self.assertTrue(control.is_visible())
                    self.assertTrue(control.evaluate('''e=>{const r=e.getBoundingClientRect(), n=document.querySelector('#navigation').getBoundingClientRect(); return r.left>=n.left && r.right<=n.right && r.top>=n.top && r.bottom<=n.bottom && document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===e;}'''))
                self.assertGreater(self.page.locator('#location-list').bounding_box()['height'], 30)
                select.select_option('ashbury')
                create.click()
        self.assertEqual(self.page.evaluate("calls.filter(c=>c[0]==='create').length"), 3)
        self.assert_clean()


if __name__ == '__main__':
    unittest.main()
