import { makeId } from './model.mjs';
import { isEditingEnabled, getEditingRevision } from './edit-mode.mjs';

const own = (object, key) => Object.hasOwn(object, key);
const editableFields = ['name','englishName','title','socialStatus','description','appearance','allegiance','overlordText','holdingsNote','periodNote','shortDescription','wowpediaUrl','lifeStatus','lifeStatusNote','lifeStatusBasis','lifeStatusScope','role','confidence','biographyFrame','canonicality'];

/** A detached full-snapshot transaction. Only supplied fields are changed. */
export function updateNoble(data, id, patch) {
  const next = structuredClone(data);
  const index = id == null ? -1 : next.nobles.findIndex(n => n.id === id);
  if (id != null && index < 0) throw Error('Персонаж больше не существует');
  const noble = index < 0 ? {id: makeId('noble')} : next.nobles[index];
  for (const [key,value] of Object.entries(patch)) {
    if (['id','overlordId','salutation'].includes(key)) continue;
    noble[key] = structuredClone(value);
  }
  if (typeof noble.name !== 'string' || !noble.name.trim()) throw Error('Укажите имя персонажа');
  if (noble.house != null && !next.factions.some(f => f.id === noble.house)) throw Error('Неизвестная фракция');
  if (own(patch,'salutation') && typeof patch.salutation !== 'string') throw Error('Обращение должно быть строкой');
  if (own(patch,'overlordId')) {
    const leader = next.nobles.find(n => n.id === patch.overlordId);
    if (patch.overlordId && (!leader || leader.id === noble.id)) throw Error('Выберите другого существующего сюзерена');
    noble.overlord = leader ? {id:leader.id,name:leader.name,relation:patch.salutation ?? ''} : null;
  }
  if (noble.overlord && typeof noble.overlord === 'object' && noble.overlord.id && !next.nobles.some(n => n.id === noble.overlord.id && n.id !== noble.id)) throw Error('Неизвестный сюзерен');
  if (noble.relations !== undefined && !Array.isArray(noble.relations)) throw Error('Ожидается массив родственных связей');
  if (noble.spouse != null && (typeof noble.spouse !== 'object' || Array.isArray(noble.spouse))) throw Error('Некорректные родственные связи');
  for (const relation of [noble.spouse,...(noble.relations ?? [])]) {
    if (relation != null && (typeof relation !== 'object' || Array.isArray(relation))) throw Error('Некорректные родственные связи');
    if (relation?.nobleId && !next.nobles.some(n => n.id === relation.nobleId && n.id !== noble.id)) throw Error('Неизвестный персонаж в родственных связях');
  }
  if (noble.fieldSources != null && (typeof noble.fieldSources !== 'object' || Array.isArray(noble.fieldSources))) throw Error('Некорректный список источников полей');
  if (noble.loreSources !== undefined && !Array.isArray(noble.loreSources)) throw Error('Некорректный список источников');
  const sourceIds=new Set(next.sources.map(source=>source.id));
  function validateSources(ids) {if(!Array.isArray(ids)||ids.some(source=>!sourceIds.has(source)))throw Error('Неизвестный источник или неверный список источников');}
  for (const ids of [noble.sources,noble.provenance?.sources,noble.localization?.sources,noble.spouse?.sourceIds,...(noble.relations ?? []).map(r=>r?.sourceIds),...Object.values(noble.fieldSources ?? {}),...(noble.loreSources ?? [])]) if(ids!==undefined)validateSources(ids);
  if (index < 0) next.nobles.push(noble);
  return next;
}

/** Reject removal while another record has a literal typed link. */
export function removeNoble(data, id) {
  if (!data.nobles.some(n => n.id === id)) throw Error('Персонаж не найден');
  const linked = data.factions.some(f => f.leaderId === id) || data.nobles.some(n => n.id !== id && (n.overlord?.id === id || n.spouse?.nobleId === id || (n.relations ?? []).some(r => r.nobleId === id))) ||
    (data.royalCouncil?.members ?? []).some(m => m.kind === 'person' && m.refId === id) ||
    Object.values(data.royalCouncil?.parties ?? {}).some(p => p?.leaderId === id) ||
    (data.royalCouncil?.members ?? []).some(m => m.leaderId === id);
  if (linked) throw Error('Персонаж используется в ссылках других записей; сначала измените эти ссылки.');
  const next=structuredClone(data);next.nobles=next.nobles.filter(n=>n.id!==id);return next;
}

const el = (tag, text = '', cls = '') => { const n=document.createElement(tag); n.textContent=text; if(cls)n.className=cls; return n; };

/** Parent commits/persists the complete snapshot. No global mode is stored here. */
export function initNobleEditor(ctx) {
  const enabled = () => ctx.isEditingEnabled?.() ?? isEditingEnabled();
  const dialog = el('dialog','','iron-dialog noble-editor'); dialog.id='noble-editor';
  const header=el('header','','dialog-head'), title=el('h2'); title.id='noble-editor-heading';
  const close=el('button','×','square'); close.type='button'; close.setAttribute('aria-label','Закрыть редактор персонажа');
  header.append(title,close); dialog.setAttribute('aria-labelledby',title.id);
  const body=el('div','','dialog-content noble-editor-body'), form=el('form'); form.id='noble-editor-form'; form.noValidate=true;
  const fields=el('div','','noble-editor-fields'), controls=new Map();
  function field(key,label,tag='input') { const wrap=el('label',label); const input=el(tag); input.id=`noble-editor-${key}`; if(tag==='textarea')input.rows=3; wrap.append(input);fields.append(wrap); controls.set(key,input);return input; }
  const names={name:'Имя',englishName:'Имя на английском',title:'Титул',socialStatus:'Положение',description:'История и характер',appearance:'Внешность',allegiance:'Принадлежность',overlordText:'Заметка о сюзерене',holdingsNote:'Заметка о владениях',periodNote:'Заметка об эпохе',shortDescription:'Краткое описание',wowpediaUrl:'Ссылка на источник',lifeStatus:'Статус жизни',lifeStatusNote:'Заметка о статусе жизни',lifeStatusBasis:'Основание статуса',lifeStatusScope:'Период статуса',role:'Роль',confidence:'Достоверность',biographyFrame:'Рамка биографии',canonicality:'Каноничность'};
  const long=new Set(['description','appearance','allegiance','overlordText','holdingsNote','periodNote','shortDescription','lifeStatusNote']);
  field('name',names.name);
  const house=field('house','Фракция / дом','select');
  field('title',names.title);field('socialStatus',names.socialStatus);
  const leader=field('overlordId','Сюзерен из реестра','select');
  const salutation=field('salutation','Обращение к сюзерену (например, Король)');
  for(const key of editableFields.filter(k=>!['name','title','socialStatus'].includes(k)))field(key,names[key],long.has(key)?'textarea':'input');
  const advanced=el('details','','noble-editor-advanced'); advanced.append(el('summary','Дополнительные поля записи (JSON)'));
  const advancedHint=el('p','Неизменённые поля сохраняются без изменений. ID, фракция и сюзерен задаются выше.');
  const json=el('textarea');json.id='noble-editor-extra';json.rows=10;json.spellcheck=false;advanced.append(advancedHint,json);
  const error=el('p','','noble-editor-error');error.id='noble-editor-error';error.setAttribute('role','alert');error.hidden=true;
  const actions=el('div','','noble-editor-actions'),save=el('button','Сохранить','brass-button'),cancel=el('button','Отмена','iron-button');save.type='submit';cancel.type='button';actions.append(save,cancel);form.append(fields,advanced,error,actions);body.append(form);dialog.append(header,body);document.body.append(dialog);
  let editId=null, initial={}, initialExtra='', originalOverlordId='', originalSalutation='';
  function choices(control, values, selected) {
    control.replaceChildren(...values.map(([value,label])=>{const option=el('option',label);option.value=value;return option;}));
    if(selected && !values.some(([value])=>value===selected)){const missing=el('option',`Удалён из реестра: ${selected}`);missing.value=selected;missing.disabled=true;control.append(missing);}
    control.value=selected ?? '';
  }
  function closeEditor(){if(dialog.open)dialog.close();}
  close.addEventListener('click',closeEditor);cancel.addEventListener('click',closeEditor);
  function open(id=null) {
    if(!enabled()) return;
    const data=ctx.getData(), noble=id==null?{}:data.nobles.find(n=>n.id===id);
    if(!noble)throw Error('Персонаж не найден');
    editId=id;title.textContent=id==null?'Новый персонаж':'Изменить персонажа';error.hidden=true;advanced.open=false;
    initial={};for(const key of editableFields){const value=typeof noble[key]==='string'?noble[key]:'';controls.get(key).value=value;initial[key]=value;}
    choices(house,[['','Без фракции'],...data.factions.map(f=>[f.id,f.name])],noble.house??'');initial.house=house.value;
    originalOverlordId=typeof noble.overlord==='object' && noble.overlord?.id || '';
    originalSalutation=typeof noble.overlord==='object' && noble.overlord?.relation || '';
    choices(leader,[['','Не выбран'],...data.nobles.filter(n=>n.id!==id).map(n=>[n.id,n.name])],originalOverlordId);salutation.value=originalSalutation;
    const extra=Object.fromEntries(Object.entries(noble).filter(([key])=>!['id','house','overlord',...editableFields].includes(key)));
    initialExtra=JSON.stringify(extra,null,2);json.value=initialExtra;
    dialog.showModal();controls.get('name').focus();
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();if(!enabled()||!dialog.open)return;error.hidden=true;
    try {
      const data=ctx.getData(), existing=editId==null?null:data.nobles.find(n=>n.id===editId);if(editId!=null&&!existing)throw Error('Персонаж больше не существует');
      const patch={};for(const key of editableFields){const value=controls.get(key).value;if(value!==initial[key] || key==='name' && editId==null)patch[key]=value;}
      if(house.value!==initial.house)patch.house=house.value||null;
      if(leader.value!==originalOverlordId||salutation.value!==originalSalutation){patch.overlordId=leader.value;patch.salutation=salutation.value;}
      if(json.value!==initialExtra){const extra=JSON.parse(json.value);if(!extra||typeof extra!=='object'||Array.isArray(extra))throw Error('Дополнительные поля должны быть объектом JSON');
        if(Object.keys(extra).some(key=>['id','house','overlord',...editableFields].includes(key)))throw Error('Основные поля изменяются в форме');
      const before=JSON.parse(initialExtra);for(const key of new Set([...Object.keys(before),...Object.keys(extra)])) {
        if (!own(extra,key)) throw Error(`Удаление дополнительного поля запрещено: ${key}`);
        if (JSON.stringify(before[key])!==JSON.stringify(extra[key])) patch[key]=extra[key];
      }
      }
      const next=updateNoble(data,editId,patch);const savedId=editId??next.nobles.at(-1).id;ctx.replaceData(next);closeEditor();ctx.toast?.('Персонаж сохранён.');ctx.onSaved?.(savedId);
    }catch(e){error.textContent=e.message;error.hidden=false;}
  });
  window.addEventListener('gilneas-edit-mode-changed',()=>{if(!enabled())closeEditor();});
  return {open,close:closeEditor,dialog};
}
