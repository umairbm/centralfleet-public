import sys,pathlib,json,zipfile,html,re
base=pathlib.Path(r'D:\indego clients\Central-fleet\mobile-app-plan');sys.path.insert(0,str(base/'tools'))
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from lxml import etree
name=base/'Central-Fleet-Mobile-Development-Plan.docx';d=Document(name)
a=json.loads((base/'project-review-inventory.json').read_text())
texts=[p.text for p in d.paragraphs]+[c.text for t in d.tables for r in t.rows for c in r.cells];text='\n'.join(texts)
missing_routes=[r['path'] for r in a['routes'] if r['path'] not in text]
missing_pages=[p for p in a['pages'] if p!='/page.tsx' and p not in text]
missing_models=[m['name'] for m in a['models'] if not any(m['name']==c.text for t in d.tables for r in t.rows for c in r.cells)]
assert not missing_routes and not missing_pages and not missing_models
assert all(f'Phase {n}' in text for n in range(8))
assert '9. Copy-ready master implementation prompt' in text
assert len({r['path'] for r in a['routes']})==387
with zipfile.ZipFile(name) as z:
 assert z.testzip() is None
 for f in z.namelist():
  if f.endswith('.xml') or f.endswith('.rels'):etree.fromstring(z.read(f))
htmlparts=['<!doctype html><html><meta charset="utf-8"><title>Central Fleet plan - content preview</title><style>body{font:14px Calibri,Arial,sans-serif;color:#172a22;background:#e8eeeb;margin:0}article{max-width:790px;margin:20px auto;background:white;padding:60px;box-shadow:0 2px 10px #bcc}h1{font-size:30px;color:#155b45}h2{font-size:23px;color:#155b45;margin-top:32px}h3{font-size:18px;color:#155b45}p{line-height:1.5}table{width:100%;border-collapse:collapse;font-size:12px;margin:15px 0 24px;table-layout:fixed}td{padding:8px;vertical-align:top;border-bottom:1px solid #d3ded7;overflow-wrap:anywhere}tr:first-child{background:#155b45;color:white;font-weight:bold}.page{border-top:2px solid #e0e8e3;margin:50px 0}.caption{color:#617269;font-size:11px}a{color:#155b45}</style><article>']
for node in d.element.body:
 if node.tag.endswith('}p'):
  para=Paragraph(node,d);s=para.style.name;esc=html.escape(para.text)
  if 'w:type="page"' in node.xml:htmlparts.append('<div class="page"></div>')
  if s=='Title':htmlparts.append('<h1>'+esc.replace('\n','<br>')+'</h1>')
  elif s.startswith('Heading'):
   level=min(int(s[-1])+1,4);htmlparts.append(f'<h{level}>{esc}</h{level}>')
  else:htmlparts.append('<p'+(' class="caption"' if s=='Caption' else '')+'>'+esc.replace('\n','<br>')+'</p>')
 elif node.tag.endswith('}tbl'):
  t=Table(node,d);htmlparts.append('<table>')
  for r in t.rows:htmlparts.append('<tr>'+''.join('<td>'+html.escape(c.text).replace('\n','<br>')+'</td>' for c in r.cells)+'</tr>')
  htmlparts.append('</table>')
htmlparts.append('</article></html>');review=base/'_review';review.mkdir(exist_ok=True)
(review/'content-preview.html').write_text(''.join(htmlparts),encoding='utf8')
report={'docx_zip_and_xml':'PASS','all_387_routes_present':True,'all_120_pages_present':True,'all_88_models_present':True,'phases_0_to_7_present':True,'master_prompt_present':True,'paragraphs':len(d.paragraphs),'tables':len(d.tables),'word_count_approx':len(text.split()),'external_reference_links':len([r for r in d.part.rels.values() if 'hyperlink' in r.reltype])}
(review/'validation.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
