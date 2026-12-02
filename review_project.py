import pathlib,re,json,collections,hashlib
root=pathlib.Path(r'D:\xamp\htdocs\Central-fleet-final')
out=pathlib.Path(r'D:\indego clients\Central-fleet\mobile-app-plan')
allowed={'.ts','.tsx','.js','.mjs','.css','.md','.prisma','.yaml','.yml'}
files=[]
for folder in ['src','docs','prisma','scripts','tests','mock-data']:
 for p in (root/folder).rglob('*'):
  if p.is_file() and p.suffix in allowed: files.append(p)
for name in ['package.json','next.config.ts','README.md','AGENTS.md','compose.local.yaml']:
 p=root/name
 if p.exists():files.append(p)
records=[];routes=[];pages=[];domains=collections.defaultdict(set);tokens=collections.Counter();groups=collections.Counter()
for p in sorted(set(files)):
 s=p.read_text(encoding='utf-8-sig',errors='replace'); rel=p.relative_to(root).as_posix(); lines=s.splitlines()
 imports=re.findall(r'(?:from\s+|import\s*\()[\'\"]([^\'\"]+)',s)
 exports=re.findall(r'export\s+(?:async\s+)?(?:function|const|class|type|interface)\s+(\w+)',s)
 flags=[x for x,pat in {'polling':r'setInterval\(|refetchInterval','unbounded-read':r'findMany\(','filesystem':r'fs/promises|from [\'\"]fs[\'\"]','external-fetch':r'fetch\(','db-write':r'prisma\.\w+\.(?:create|update|delete|upsert)','cache':r'cache|revalidate','test':r'\.test\.'}.items() if re.search(pat,s)]
 record=dict(path=rel,lines=len(lines),sha256=hashlib.sha256(s.encode()).hexdigest(),imports=imports,exports=exports,flags=flags)
 records.append(record)
 if rel.startswith('src/app/api/') and p.name=='route.ts':
  endpoint='/'+rel[len('src/app/'):].removesuffix('/route.ts')
  methods=re.findall(r'export\s+(?:async\s+)?function\s+(GET|POST|PATCH|PUT|DELETE|OPTIONS|HEAD)\b',s)
  auth=sorted(set(re.findall(r'\b(require\w*Auth\w*|requirePartnerApi|getSessionFromCookie|verify\w*(?:Token|Signature))\b',s)))
  routes.append(dict(path=endpoint,methods=methods,source=rel,lines=len(lines),auth=auth))
 if rel.startswith('src/app/') and p.name=='page.tsx':pages.append('/'+rel[len('src/app/'):].removesuffix('/page.tsx'))
 for d in re.findall(r'https?://([a-zA-Z0-9.-]+)',s): domains[d].add(rel)
 group='/'.join(rel.split('/')[:3]);groups[group]+=1
schema=(root/'prisma/schema.prisma').read_text(encoding='utf8')
models=[]
for name,body in re.findall(r'model\s+(\w+)\s*\{([\s\S]*?)^\}',schema,re.M):
 models.append(dict(name=name,table=(re.search(r'@@map\("([^"]+)"\)',body).group(1) if re.search(r'@@map\("([^"]+)"\)',body) else name),indexes=re.findall(r'@@(?:index|unique)\(([^\n]+)',body),fields=[l.strip() for l in body.splitlines() if l.strip() and not l.strip().startswith('//')]))
audit=dict(root=str(root),files=records,pages=pages,routes=routes,models=models,enums=re.findall(r'enum\s+(\w+)',schema),groups=dict(groups),domains={k:sorted(v) for k,v in domains.items()})
(out/'project-review-inventory.json').write_text(json.dumps(audit,indent=2),encoding='utf8')
print(json.dumps({'files_read':len(records),'lines':sum(r['lines'] for r in records),'pages':len(pages),'api_routes':len(routes),'http_handlers':sum(len(r['methods']) for r in routes),'models':len(models),'enums':len(audit['enums']),'api_groups':dict(collections.Counter(r['path'].split('/')[2] for r in routes))},indent=2))
print('PAGES\n'+'\n'.join(pages));print('LIBRARY FOLDERS\n'+'\n'.join(str(p.relative_to(root)) for p in (root/'src/lib').iterdir() if p.is_dir()))
audit={'root':str(root),'files':records,'routes':routes,'pages':pages,'models':models,'enums':re.findall(r'^enum\s+(\w+)',schema,re.M),'domains':{k:sorted(v) for k,v in domains.items()},'groups':dict(groups)}
(out/'project-inventory.json').write_text(json.dumps(audit,indent=2),encoding='utf8')
