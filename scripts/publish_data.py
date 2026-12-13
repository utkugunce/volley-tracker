"""Push validated data from the collector to main without rewriting history."""
import os
import subprocess


def run(*args):
    return subprocess.run(args, check=True, text=True, capture_output=True).stdout.strip()


def publish():
    paths = set(run('git', 'diff', '--name-only', '-z', 'HEAD').split('\0'))
    paths.update(run('git', 'ls-files', '--others', '--exclude-standard', '-z').split('\0'))
    paths.discard('')
    if not paths:
        print('No data changes.')
        return None
    if any(not (p.startswith('data/') or p == 'src/utils/citySlugs.ts') for p in paths):
        raise RuntimeError('Unexpected non-data changes; refusing to publish.')
    if run('git', 'branch', '--show-current') != 'main':
        raise RuntimeError('The collector must start from main.')
    run('git', 'add', '--', *sorted(paths))
    run('git', '-c', 'user.name=github-actions[bot]', '-c',
        'user.email=41898282+github-actions[bot]@users.noreply.github.com',
        'commit', '-m', 'Update TVF data')
    run('git', 'push', 'origin', 'HEAD:refs/heads/main')
    if any(p.startswith('data/cities/') or p == 'data/fixtures.json' for p in paths):
        if output := os.getenv('GITHUB_OUTPUT'):
            with open(output, 'a', encoding='utf-8') as stream:
                print('import_data=true', file=stream)
    return 'main'


if __name__ == '__main__':
    publish()
