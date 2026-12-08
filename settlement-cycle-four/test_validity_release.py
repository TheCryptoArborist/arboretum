"""The compatibility release may change only the Season 4 JavaScript bundle."""
from pathlib import Path
from unittest.mock import patch
import importlib.util
import json
import unittest

spec = importlib.util.spec_from_file_location('validity_release_test', Path(__file__).with_name('validity-release.py'))
hotfix = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hotfix)


class ValidityReleaseTests(unittest.TestCase):
    def candidate(self):
        files = json.loads((hotfix.BASELINE / 'candidate.json').read_text())['applicationFiles']
        next(x for x in files if x['path'] == hotfix.CHANGED)['sha256'] = 'a' * 64
        return files

    def test_fixed_authenticated_baseline(self):
        baseline = hotfix.baseline_record()
        self.assertEqual(baseline['publishedDeployId'], hotfix.OLD)
        self.assertEqual(len(baseline['rawDeployedAssets']), 112)

    def test_only_season_four_bundle_can_change(self):
        with patch.object(hotfix.release, 'application_inventory', return_value=self.candidate()):
            self.assertEqual(hotfix.preservation()['existingApplicationFilesPreserved'], 111)
        for path in ['admin/season-four/index.html', 'admin/season-four/admin.css', 'index.html', 'admin/season-three/admin.mjs']:
            files = self.candidate()
            next(x for x in files if x['path'] == path)['sha256'] = 'b' * 64
            with patch.object(hotfix.release, 'application_inventory', return_value=files), self.assertRaises(AssertionError):
                hotfix.preservation()

    def test_extra_or_missing_runtime_files_are_rejected(self):
        for files in [self.candidate()[:-1], self.candidate() + [{'path': 'extra.js'}]]:
            with patch.object(hotfix.release, 'application_inventory', return_value=files), self.assertRaises(AssertionError):
                hotfix.preservation()


if __name__ == '__main__':
    unittest.main()
