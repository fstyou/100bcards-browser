const $=id=>document.getElementById(id);
const fields=[
  ['id','游戏编号','number'],['name','姓名','text'],['original','原名','text'],['birth','出生时间','date'],['death','死亡时间','date'],['country','国家','text'],['countryCode','国家代码','text'],['occupation','职业分类','text'],['title','游戏身份','text'],['category','人物类别','text'],['place','地点','text'],['region','地区','text'],['sex','性别','text'],['qid','Wikidata 编号','text'],['status','历史卡池状态','text'],['lifespan','游戏寿命（月）','number'],['fameOrder','网站知名度顺位','number'],['looks','收录相貌估计','number'],['happiness','收录幸福估计','number'],['talentNames','天赋名称','text'],['talentCount','天赋数','number'],['bestTalent','最佳天赋名次','number'],['cardTier','卡面稀有度','text'],['cardScore','卡面总分','number'],['peakRange','共同达峰年月范围','text'],...AXES.map((axis,i)=>['peak'+i,axis+'峰值','number'])
];
const searchFields=fields.slice();
fields.push(['focusRank','指定天赋名次','number'],['focusTier','指定天赋稀有度','text']);
const fieldMap=new Map(fields.map(([key,label,type])=>[key,{label,type}]));
const listFields=['name','birth','death','country','title'];
const snapshotData=JSON.parse($('bootstrap').textContent);
const PAGE_SIZE=30;
let supplements={};
let records=snapshotData.records, byId=new Map(), searchIndex=new Map();
let visible=[], sortKey='name', ascending=true, page=0, selectedId=null, conditions=[];

function make(tag,text,className){
  const element=document.createElement(tag);
  if(text!==undefined) element.textContent=text;
  if(className) element.className=className;
  return element;
}

function selectOptions(select, entries){
  const current=select.value;
  select.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
  if(entries.some(([value])=>String(value)===current)) select.value=current;
}

function showValue(person,key){
  if(key==='birth'||key==='death') return person[key+'Text'];
  const value=person[key];
  if(value===''||value===null||value===undefined) return '—';
  return typeof value==='number'?numberText.format(value):value;
}

function setRecords(next){
  records=next;
  byId=new Map(records.map(person=>[person.id,person]));
  searchIndex=new Map(records.map(person=>[person.id,normalize(searchFields.map(([key])=>showValue(person,key)).join(' '))]));
  for(const key of ['country','occupation']){
    const values=[...new Set(records.map(person=>person[key]).filter(Boolean))].sort(sortText.compare);
    selectOptions($(key),[['','全部'],...values.map(value=>[value,value])]);
  }
  const talents=[...new Set(records.flatMap(person=>person.talent.map(item=>item.label)))].sort(sortText.compare);
  selectOptions($('focus-talent'),[['','全部'],...talents.map(value=>[value,value])]);
  setFocusTalent(false);
  if(!byId.has(selectedId)) selectedId=null;
  updateList(true);
  renderDetails();
}

function setFocusTalent(sort){
  const label=$('focus-talent').value;
  for(const person of records){
    const match=label?person.talent.find(item=>item.label===label):null;
    person.focusRank=match?.rank??null;
    person.focusTier=match?.tier??'';
  }
  if(sort&&label) {sortKey='focusRank';ascending=true;$('sort-by').value=sortKey;}
  if(sort&&!label&&sortKey==='focusRank') {sortKey='name';ascending=true;$('sort-by').value=sortKey;}
}

function createCondition(){
  const config={field:'name',operator:'contains',value:''};
  conditions.push(config);
  const row=make('div',undefined,'filter-row');
  const field=make('select'), operator=make('select'), value=make('input'), remove=make('button','删除');
  field.setAttribute('aria-label','筛选字段');operator.setAttribute('aria-label','筛选条件');value.setAttribute('aria-label','筛选值');remove.type='button';
  selectOptions(field,fields.map(([key,label])=>[key,label])); field.value=config.field;
  function operations(){
    const type=fieldMap.get(config.field).type;
    const entries=type==='text'?[['contains','包含'],['eq','等于'],['empty','无记录']]:[['eq','等于'],['gte','大于等于'],['lte','小于等于'],['empty','无记录']];
    selectOptions(operator,entries);
    config.operator=operator.value;
    value.disabled=operator.value==='empty';
    value.placeholder=type==='date'?'如 1859 或 1859-02':type==='number'?'输入数字':'输入关键词';
  }
  field.onchange=()=>{config.field=field.value;operations();updateList(true);};
  operator.onchange=()=>{config.operator=operator.value;value.disabled=operator.value==='empty';updateList(true);};
  value.oninput=()=>{config.value=value.value;updateList(true);};
  remove.onclick=()=>{conditions=conditions.filter(item=>item!==config);row.remove();updateList(true);};
  operations();row.append(field,operator,value,remove);$('advanced').append(row);value.focus();
}

function compileConditions(){
  return conditions.map(({field,operator,value})=>{
    const type=fieldMap.get(field).type;
    if(operator==='empty') return person=>person[field]===null||person[field]==='';
    if(!value.trim()) return ()=>true;
    if(type==='text'){
      const target=normalize(value);
      return person=>operator==='eq'?normalize(person[field])===target:normalize(person[field]).includes(target);
    }
    const numeric=type==='number'?Number(normalize(value).replace(/,/g,'')):null;
    const limit=type==='date'?parseCalendar(value):Number.isFinite(numeric)?{start:numeric,end:numeric}:null;
    if(!limit) return ()=>false;
    return person=>{
      const raw=person[field]; if(raw===null||raw==='') return false;
      const n=Number(raw);
      return operator==='gte'?n>=limit.start:operator==='lte'?n<=limit.end:n>=limit.start&&n<=limit.end;
    };
  });
}

function comparePeople(a,b){
  const left=a[sortKey],right=b[sortKey];
  if(left===right) return Number(a.id)-Number(b.id);
  if(left===null||left==='') return 1;
  if(right===null||right==='') return -1;
  const delta=fieldMap.get(sortKey).type==='text'?sortText.compare(left,right):Number(left)-Number(right);
  return ascending?delta:-delta;
}

function updateList(reset){
  if(reset) page=0;
  const query=normalize($('search').value).split(/\s+/).filter(Boolean);
  const country=$('country').value,occupation=$('occupation').value,only=$('active-only').checked, focus=$('focus-talent').value;
  const checks=compileConditions();
  visible=records.filter(person=>(!only||person.death!==null)&&(!country||person.country===country)&&(!occupation||person.occupation===occupation)&&(!focus||person.focusRank!==null)&&query.every(part=>searchIndex.get(person.id).includes(part))&&checks.every(check=>check(person))).sort(comparePeople);
  if(!selectedId&&visible.length) selectedId=visible[0].id;
  renderList();
}

function renderList(){
  const total=visible.length, pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
  page=Math.max(0,Math.min(page,pages-1));
  const shownFields=$('focus-talent').value?[...listFields,'focusRank']:listFields;
  const header=make('tr');
  for(const key of shownFields){
    const column=make('th'), button=make('button',fieldMap.get(key).label+(key===sortKey?(ascending?' ↑':' ↓'):''));
    column.scope='col';button.type='button';
    if(key===sortKey) column.setAttribute('aria-sort',ascending?'ascending':'descending');
    button.onclick=()=>{if(sortKey===key) ascending=!ascending;else {sortKey=key;ascending=true;} $('sort-by').value=sortKey;updateList(true);};
    column.append(button);header.append(column);
  }
  $('head').replaceChildren(header); $('sort-order').textContent=ascending?'升序':'降序';
  const list=document.createDocumentFragment();
  for(const person of visible.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE)){
    const row=make('tr'); if(person.id===selectedId) row.className='active';
    for(const key of shownFields){
      const cell=make('td');
      if(key==='name'){
        const button=make('button',person.name,'person'); button.type='button';
        button.onclick=()=>{selectedId=person.id;renderList();renderDetails(true);if(innerWidth<=800) $('details').scrollIntoView({block:'start',behavior:'smooth'});};
        cell.append(button,make('span',person.original||person.id,'secondary'));
      }else cell.textContent=showValue(person,key);
      row.append(cell);
    }
    list.append(row);
  }
  if(!total){const row=make('tr'), cell=make('td','没有匹配结果，试试减少筛选条件。','empty');cell.colSpan=shownFields.length;row.append(cell);list.append(row);}
  $('rows').replaceChildren(list);
  $('count').textContent=total?`第 ${page*PAGE_SIZE+1}–${Math.min((page+1)*PAGE_SIZE,total)} 位，共 ${numberText.format(total)} 位`:'0 位';
  $('first').disabled=$('prev').disabled=page===0; $('next').disabled=$('last').disabled=page>=pages-1;
}

function showCard(clear){
  if(clear) $('snippet').value='';
  $('copy').disabled=!$('snippet').value;
  $('card-status').textContent='';$('card-status').className='';
}

function renderDetails(updateDates=false){
  const person=byId.get(selectedId);
  $('name').textContent=person?.name??'选择人物';$('original').textContent=person?.original??'';$('status-tag').textContent=person?.status??'';
  $('facts').replaceChildren();$('talent-list').replaceChildren();$('talents').hidden=!person?.talent.length;
  const disabled=!person||person.death===null;
  $('card-form').querySelector('button[type=submit]').disabled=disabled;
  if(!person) return;
  const detailKeys=['id','sex','birth','death','country','countryCode','region','place','occupation','title','category','qid','lifespan','fameOrder','looks','happiness','cardTier','cardScore','peakRange',...AXES.map((_,i)=>'peak'+i)];
  for(const key of detailKeys){
    const value=showValue(person,key);if(value==='—'&&!['birth','death'].includes(key)) continue;
    const group=make('div');group.append(make('dt',fieldMap.get(key).label));
    const dd=make('dd',value);
    if(key==='qid'&&/^Q\d+$/.test(value)){const link=make('a',value);link.href='https://www.wikidata.org/wiki/'+value;link.target='_blank';link.rel='noopener';dd.replaceChildren(link);}
    group.append(dd);$('facts').append(group);
  }
  for(const item of person.talent){const row=make('div',undefined,'talent-item');row.append(make('span',item.label),make('span',item.tier+' · 第 '+numberText.format(item.rank)+' 名'));$('talent-list').append(row);}
  if(updateDates||!$('year').value){
    const defaultIndex=person.birth+Math.min(360,Math.max(0,(person.lifespan??1)-1));
    const year=Math.floor(defaultIndex/12);
    $('year').value=year<1?year-1:year;$('month').value=defaultIndex-year*12+1;
  }
  if(updateDates) showCard(true);
}

async function refresh(){
  const button=$('refresh');
  button.disabled=true;
  $('live').textContent='正在读取本站已发布的人物数据…';
  try{
    const response=await fetch('./data/people.json',{signal:AbortSignal.timeout(15000),cache:'no-cache'});
    if(!response.ok) throw new Error('HTTP '+response.status);
    const published=await response.json();
    if(!Array.isArray(published.records)||!published.records.length) throw new Error('人物数据为空');
    setRecords(published.records);
    supplements=Object.fromEntries(published.records.filter(row=>row.cardScore!==null).map(row=>[row.id,
      [row.name,row.birth,row.death,{score:row.cardScore,tier:row.cardTier,range:row.peakRange,peaks:AXES.map((_,i)=>row['peak'+i])}]
    ]));
    showCard(true);
    const stamp=published.date?.slice(0,10)??'日期未记录';
    $('live').textContent='已发布数据 · '+stamp+' · '+numberText.format(records.length)+' 位人物';
  }catch(error){
    $('live').textContent=records.length?'读取失败，仍可使用已经加载的数据。':'未能读取已发布数据，可再试一次或导入官网网页源文件。';
    console.warn(error.message);
  }finally{button.disabled=false;}
}

$('import-source').onchange=async event=>{
  const file=event.target.files[0];if(!file) return;
  try{
    if(file.size>24_000_000) throw new Error('文件超过 24 MB。');
    const next=parseCatalog(await file.text(),supplements);setRecords(next);showCard(true);
    $('live').textContent='已导入 '+numberText.format(next.length)+' 位人物';
  }catch(error){$('live').textContent='导入失败：'+error.message;}
  finally{event.target.value='';}
};
selectOptions($('sort-by'),fields.map(([key,label])=>[key,label]));$('sort-by').value=sortKey;
selectOptions($('month'),Array.from({length:12},(_,i)=>[i+1,(i+1)+' 月']));
$('add-filter').onclick=createCondition;
$('focus-talent').onchange=()=>{setFocusTalent(true);updateList(true);renderDetails();};
for(const key of ['search','country','occupation','active-only']) $(key).addEventListener('input',()=>updateList(true));
$('sort-by').onchange=()=>{sortKey=$('sort-by').value;updateList(true);};$('sort-order').onclick=()=>{ascending=!ascending;updateList(true);};
for(const [key,change] of [['first',()=>0],['prev',()=>page-1],['next',()=>page+1],['last',()=>Math.ceil(visible.length/PAGE_SIZE)-1]]) $(key).onclick=()=>{page=change();renderList();};
$('refresh').onclick=refresh;
for(const key of ['year','month']) $(key).oninput=()=>showCard(true);
$('card-form').onsubmit=event=>{
  event.preventDefault();showCard(true);
  try{
    const person=byId.get(selectedId), year=Number($('year').value),month=Number($('month').value);
    if(!person) throw new Error('请先选择人物。');
    const {age,key,code}=cardSnippet(person,year,month);
    $('snippet').value=code;$('copy').disabled=false;
    $('card-status').textContent=`${Math.floor(age/12)} 岁 ${age%12} 个月 · 本地卡片标识 ${key}`;
  }catch(error){$('card-status').className='error';$('card-status').textContent=error.message;}
};
$('copy').onclick=async()=>{
  try{
    if(!navigator.clipboard) throw new Error('Clipboard API unavailable');
    await navigator.clipboard.writeText($('snippet').value);
    $('copy').textContent='已复制';setTimeout(()=>$('copy').textContent='复制代码',1800);
  }catch{$('snippet').focus();$('snippet').select();$('copy').textContent='已选中，请按复制';}
};
setRecords(records);
refresh();
