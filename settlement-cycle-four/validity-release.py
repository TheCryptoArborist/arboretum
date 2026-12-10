"""Release only the Season 4 SDK compatibility bundle; preserve 111 live assets.

Reuse the journaled source build and exact-source CI gate. No wallet operations.
The historical initial-release helper and its evidence remain unchanged.
"""
from pathlib import Path
import importlib.util
import json

spec = importlib.util.spec_from_file_location('season_four_initial_release', Path(__file__).with_name('release.py'))
focused = importlib.util.module_from_spec(spec)
spec.loader.exec_module(focused)
release, ROOT = focused.release, focused.ROOT
BASELINE = ROOT / 'settlement-cycle-four/verification/hosted'
OLD = '6afcb3bc4af33f3c8870bb81'
CHANGED = 'admin/season-four/admin.mjs'
focused.OLD = release.OLD = OLD
focused.RELEASE_MODE = 'season-four-validity-compatibility'
focused.NEW = release.NEW = []
release.CHANGED = {CHANGED}


def baseline_record():
    raw = (BASELINE / 'candidate.json').read_bytes()
    assert focused.sha(raw) == '3a42ee3e4a375d4c490d1d8c0e1b784e1bd82dafa8aa9e21f8f40791056d4ee4'
    candidate = json.loads(raw)
    observed = json.loads((BASELINE / 'hosted-assets.json').read_text())
    assert candidate['sourceCommit'] == 'c80302c3d9bae8878686300d24e7d09e4d3e38bd'
    assert candidate['sourceTree'] == 'cd140c54d3f058f0ebb8f724cb38f3105d7e49e1'
    assert observed['siteId'] == focused.SITE and observed['publishedDeployId'] == OLD
    assert observed['sourceUpload']['candidateEvidenceSha256'] == focused.sha(raw)
    assert observed['sourceUpload']['sourceCommit'] == candidate['sourceCommit']
    inventory = {item['path']: item for item in observed['completePublishedInventory']}
    assets = {item['path']: item for item in observed['rawDeployedAssets']}
    assert len(candidate['applicationFiles']) == len(inventory) == len(assets) == 112
    for item in candidate['applicationFiles']:
        old, actual = inventory[item['path']], assets[item['path']]
        assert old['matches'] and actual['matches']
        assert old['sha1'] == item['sha1'] and old['bytes'] == item['bytes']
        assert actual['sha256'] == item['sha256']
    return observed


def preservation():
    focused.preserved_sources()
    baseline = baseline_record()
    files = release.application_inventory()
    current = {item['path']: item for item in files}
    prior = {item['path']: item for item in baseline['rawDeployedAssets']}
    assert set(current) == set(prior) and len(current) == 112
    assert all(not file.is_symlink() for file in (ROOT / 'dist').rglob('*'))
    for name, item in current.items():
        if name != CHANGED:
            assert item['sha256'] == prior[name]['sha256'], 'Preserved asset changed: ' + name
    assert current[CHANGED]['bytes'] > 0 and current[CHANGED]['sha256'] != prior[CHANGED]['sha256']
    return {'releaseMode': focused.RELEASE_MODE, 'existingApplicationFilesPreserved': 111,
        'completeApplicationFileCount': 112, 'changedApplicationFiles': [CHANGED], 'addedRuntimeFiles': [],
        'preservedBackendAndDependencySha256': focused.preserved_sources()}


def preflight():
    focused.preserved_sources()
    result = focused.previous.original_preflight()
    return {**result, 'releaseMode': focused.RELEASE_MODE, 'existingApplicationFileCount': 112,
        'expectedChangedApplicationFiles': [CHANGED], 'expectedAddedRuntimeFiles': []}


focused.baseline_record = release.baseline_record = baseline_record
focused.preservation = release.preservation = preservation
focused.preflight = release.preflight = preflight

if __name__ == '__main__':
    focused.main()
