import subprocess
import pytest
from scripts.publish_data import publish


def git(repo, *args):
    return subprocess.run(['git', '-C', str(repo), *args], check=True, text=True, capture_output=True).stdout.strip()


@pytest.fixture
def repository(tmp_path, monkeypatch):
    remote = tmp_path / 'origin.git'
    repo = tmp_path / 'work'
    subprocess.run(['git', 'init', '--bare', str(remote)], check=True, capture_output=True)
    subprocess.run(['git', 'init', '-b', 'main', str(repo)], check=True, capture_output=True)
    (repo / 'data').mkdir()
    (repo / 'data/cities.json').write_text('{"value":1}')
    git(repo, 'add', '.')
    git(repo, '-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-m', 'base')
    git(repo, 'remote', 'add', 'origin', str(remote))
    git(repo, 'push', '-u', 'origin', 'main')
    monkeypatch.chdir(repo)
    return repo, remote


def test_pushes_fixtures_to_main(repository):
    repo, remote = repository
    (repo / 'data/fixtures.json').write_text('[]')
    assert publish() == 'main'
    assert git(remote, 'show', 'main:data/fixtures.json') == '[]'


def test_rejects_non_main_branch(repository):
    repo, _ = repository
    git(repo, 'switch', '-c', 'other')
    (repo / 'data/cities.json').write_text('[]')
    with pytest.raises(RuntimeError, match='main'):
        publish()


def test_no_changes_skips_push(repository):
    _, remote = repository
    before = git(remote, "rev-parse", "main")
    assert publish() is None
    assert git(remote, "rev-parse", "main") == before


def test_unrelated_source_changes_are_rejected_before_publish(repository):
    repo, remote = repository
    before = git(remote, 'rev-parse', 'refs/heads/main')
    (repo / 'app.py').write_text('unexpected')
    with pytest.raises(RuntimeError, match='non-data'):
        publish()
    assert git(remote, 'rev-parse', 'refs/heads/main') == before


def test_generated_city_allowlist_can_accompany_data(repository):
    repo, remote = repository
    (repo / 'src/utils').mkdir(parents=True)
    (repo / 'src/utils/citySlugs.ts').write_text('export const CITY_SLUGS = [];')
    (repo / 'data/cities.json').write_text('[]')
    assert publish() == 'main'
    assert git(remote, 'show', 'main:src/utils/citySlugs.ts') == 'export const CITY_SLUGS = [];'
