import test from 'node:test'
import assert from 'node:assert/strict'
import { execute } from '../engine/flow.mjs'
import { decodeWorkflow, encodeWorkflow } from '../src/model.ts'
const node = (id,kind,options={}) => ({id,kind,name:id,x:0,y:0,...options})
const edge = (from,port,to)=>({from,port,to})
const graph = (steps,links)=>({name:'Large flow',steps,links,example:0,custom:true})
function run(steps,links,rows) {
 const restored=decodeWorkflow(encodeWorkflow(graph(steps,links)))
 return execute({columns:['Team','Name'],rows,nodes:restored.steps,links:restored.links})
}
test('100 steps round-trip and run, but 101 is rejected',()=>{
 const steps=[node('input','source'),...Array.from({length:98},(_,i)=>node('s'+i,'trim')),node('end','output')]
 const links=steps.slice(0,-1).map((n,i)=>edge(n.id,'out',steps[i+1].id))
 assert.deepEqual(run(steps,links,[['A',' a ']]).results[0].rows,[['A','a']])
 assert.throws(()=>execute({columns:['Team'],rows:[['A']],nodes:[...steps,node('extra','output')],links}),/100 steps/)
 assert.throws(()=>encodeWorkflow(graph([...steps,node('extra','output')],links)),/Invalid workflow/)
})
test('switch, transform and multi-input merge preserve CSV order and handle empty paths',()=>{
 const steps=[node('input','source'),node('choose','switch',{field:'Team',value:'A',value2:'B'}),
 node('upper','transform',{field:'Name',mode:'upper',value:''}),node('lower','transform',{field:'Name',mode:'lower',value:''}),
 node('combine','merge'), node('end','output')]
 const links=[edge('input','out','choose'),edge('choose','case1','upper'),edge('choose','case2','lower'),
 edge('choose','other','combine'),edge('upper','out','combine'),edge('lower','out','combine'),edge('combine','out','end')]
 const outcome=run(steps,links,[['B','Bo'],[' a ','Al'],['C','Cy'],['B','De']])
 assert.deepEqual(outcome.results,[{id:'end',rows:[['B','bo'],[' a ','AL'],['C','Cy'],['B','de']]}])
 assert.equal(outcome.trace.filter(t=>t.id==='combine').length,1)
 assert.deepEqual(run(steps,links,[['B','Bo']]).results[0].rows,[['B','bo']])
 assert.throws(()=>run(steps,links.map(l=>l.from==='combine'?edge('combine','out','choose'):l),[['B','Bo']]),/Invalid workflow/)
 assert.throws(()=>run(steps.map(s=>s.id==='choose'?{...s,value2:' a '}:s),links,[['B','Bo']]),/two different/)
})

test('larger private snapshot and daily limits migrate without weakening owner policies',async()=>{
 const { PGlite }=await import('@electric-sql/pglite')
 const { readFile }=await import('node:fs/promises')
 const db=new PGlite()
 try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated,anon;
    insert into auth.users values ('00000000-0000-0000-0000-000000000123');`)
  for(const name of ['workspace','scheduling','sharing','daily','larger-workflows'])
   await db.exec(await readFile(new URL('../database/'+name+'.sql',import.meta.url),'utf8'))
  await db.exec(`set role authenticated; set request.jwt.claim.sub='00000000-0000-0000-0000-000000000123';`)
  const steps=Array.from({length:100},(_,i)=>node('s'+i,'trim'))
  const links=Array.from({length:160},()=>edge('s0','out','s1'))
  await db.query('insert into public.workflow_snapshots(document) values ($1::jsonb)',[encodeForDatabase(steps,links)])
  await db.query("insert into public.daily_workflows(name,payload) values ('Large workflow',$1::jsonb)",[JSON.stringify({nodes:steps,links,columns:['Team'],rows:[['A']]})])
  await assert.rejects(()=>db.query('insert into public.workflow_snapshots(document) values ($1::jsonb)',[encodeForDatabase([...steps,node('tooMany','trim')],links)]),/snapshot_shape/)
  await db.exec("set request.jwt.claim.sub='00000000-0000-0000-0000-000000000124';")
  assert.equal((await db.query('select id from public.workflow_snapshots')).rows.length,0)
  assert.equal((await db.query('select id from public.daily_workflows')).rows.length,0)
 } finally { await db.close() }
})
const encodeForDatabase=(steps,links)=>JSON.stringify({format:'flowforge/1',graph:graph(steps,links)})
