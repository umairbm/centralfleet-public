"""Read every planning/source document and generate a reproducible coverage inventory.
No secrets, document payloads, database records, or production mutations are included.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import xml.etree.ElementTree as ET
import zipfile

parser = argparse.ArgumentParser()
parser.add_argument('--backend', type=Path, default=Path(r'D:\xamp\htdocs\Central-fleet-final'))
parser.add_argument('--check-local-database', action='store_true', help='Read table metadata from the known local Docker container only')
args = parser.parse_args()
mobile = Path(__file__).resolve().parents[1]
planning = mobile.parent
records = []
sources = [p for p in planning.iterdir() if p.suffix in {'.docx', '.csv', '.json', '.py'}]
sources += list((args.backend / 'docs').rglob('*.md'))
sources += list((args.backend / 'docs' / 'postman').glob('*.json'))
sources += [args.backend / 'README.md', args.backend / 'AGENTS.md']
for path in sorted(sources):
    data = path.read_bytes()
    if path.suffix == '.docx':
        with zipfile.ZipFile(path) as archive:
            root = ET.fromstring(archive.read('word/document.xml'))
            ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
            text = '\n'.join(''.join(n.text or '' for n in p.findall('.//w:t', ns)) for p in root.findall('.//w:p', ns))
    else:
        text = data.decode('utf-8-sig', errors='replace')
    label = ('backend/' + path.relative_to(args.backend).as_posix()) if path.is_relative_to(args.backend) else ('planning/' + path.name)
    records.append({'source': label, 'sha256': hashlib.sha256(data).hexdigest(), 'lines': len(text.splitlines()),
                    'headings': re.findall(r'^#{1,3} (.+)$', text, re.M),
                    'endpoint_mentions': sorted(set(re.findall(r'/api/[\w/\[\]:{}.-]+', text))) if path.suffix in {'.md', '.docx'} else []})

def disposition(path):
    if '/mobile/auth/' in path: return 'Foundation: reused by this build'
    if '/carriers/loads' in path or '/carriers/me' in path: return 'Carrier MVP: read access started; mutations/evidence next'
    if '/carriers/' in path or '/carrier/' in path: return 'Carrier completion: rates, documents, tracking, onboarding, payments'
    if '/portal/' in path: return 'Customer phase: organization-scoped native workflows'
    if '/v1/' in path or '/webhook/' in path or '/ringcentral/' in path: return 'Server integration: credentials and execution remain server-side'
    if '/dev/' in path or path == '/dev': return 'Web-only: developer tools'
    if '/admin/' in path or path == '/admin': return 'Staff/advanced phases: blocked on staff bearer permissions; dense tools web-first'
    return 'Public/shared: retain web initially; review authorized native deep links later'

routes = []
for path in sorted((args.backend / 'src/app/api').rglob('route.ts')):
    text = path.read_text(encoding='utf-8-sig')
    endpoint = '/' + path.parent.relative_to(args.backend / 'src/app').as_posix()
    routes.append({'path': endpoint, 'methods': re.findall(r'export\s+(?:async\s+)?function\s+(GET|POST|PATCH|PUT|DELETE|OPTIONS|HEAD)\b', text), 'disposition': disposition(endpoint)})
pages = []
for path in sorted((args.backend / 'src/app').rglob('page.tsx')):
    endpoint = '/' + path.parent.relative_to(args.backend / 'src/app').as_posix()
    pages.append({'path': endpoint, 'disposition': disposition(endpoint)})
schema = (args.backend / 'prisma/schema.prisma').read_text(encoding='utf-8-sig')
result = {'review_date': '2026-12-01', 'method': 'Full document text extraction and static coverage scan, plus focused manual inspection of auth, carrier read routes, DTO mapping, local setup and mobile plan. Not a line-by-line runtime/security audit.',
          'documents': records, 'current_prisma_models': len(re.findall(r'^model\s+', schema, re.M)), 'api_routes': routes, 'web_pages': pages,
          'findings': [
              'Docker PostgreSQL is present at host loopback port 55432; Next.js exposes the APIs separately on port 3000.',
              'Local read-only metadata check found 80 public base tables. Model counts and table counts are different measures; schema/deployment reconciliation remains open.',
              'Setup.md is historical (39-table design). Use current schema and deployed metadata as evidence.',
              'Carrier contract has stale cookie-only and status statements. Current requireCarrierAuth supports mobile bearer tokens and checks membership.',
              'Existing /api/v1 is a server-to-server customer partner API; never embed its refresh credential in mobile.',
              'Staff bearer authorization and bearer-aware organization switching remain backend work.',
              'Carrier loads endpoint is unpaginated and can geocode every row. Bounded server reads remain a release prerequisite.',
              'Refresh rotation concurrency, durable idempotency/conflicts, private uploads, offline drafts/outbox and push remain unfinished.',
              'Carrier company membership exists; individual driver assignment restrictions are not assumed.',
              'Local backend rejects unauthenticated carrier requests with HTTP 401; authenticated and deployed contracts are not yet verified.',
              'Read-only production GET probes: https://centralfleet.ca/api/carriers/me returned JSON 401; /api/mobile/auth/login returned 405. No credentials or mutations were sent; authenticated deployment parity remains unverified.',
          ]}
destination = mobile / 'docs/document-review.json'
if args.check_local_database:
    probe = subprocess.run(['docker', 'exec', 'central-fleet-local-postgres-1', 'psql', '-U', 'postgres', '-d', 'centralfleet', '-Atc',
                            "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name"],
                           check=True, capture_output=True, text=True)
    tables = set(probe.stdout.splitlines())
    models = {}
    for name, body in re.findall(r'^model\s+(\w+)\s*\{(.*?)^\}', schema, re.M | re.S):
        mapped = re.search(r'@@map\("([^"]+)"\)', body)
        models[name] = mapped.group(1) if mapped else name
    result['local_database_metadata'] = {'public_base_tables': len(tables), 'missing_model_tables': [
        {'model': model, 'table': table} for model, table in models.items() if table not in tables],
        'mobile_refresh_table_exists': models.get('MobileRefreshToken') in tables,
        'check': 'Read-only table metadata; column and migration compatibility not audited.'}
destination.parent.mkdir(exist_ok=True)
destination.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(json.dumps({'documents_scanned': len(records), 'api_routes': len(routes), 'web_pages': len(pages), 'prisma_models': result['current_prisma_models'], 'report': str(destination)}))
