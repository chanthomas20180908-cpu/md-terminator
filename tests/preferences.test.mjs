import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync(new URL('../src/preferences.ts',import.meta.url),'utf8');
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {readPreferences,savePreferences,DEFAULT_PREFERENCES,sanitizePreferences}=await import('data:text/javascript;base64,'+Buffer.from(output).toString('base64'));
const polluted={...DEFAULT_PREFERENCES,theme:'nord',history:['private'],draft:'private',text:'private',path:'/private'};
const expected={...DEFAULT_PREFERENCES,theme:'nord'};

test('web storage receives only the whitelisted preference fields',t=>{
  const storage=new Map();
  globalThis.window={localStorage:{setItem:(key,value)=>storage.set(key,value),getItem:key=>storage.get(key)}};
  t.after(()=>{delete globalThis.window;});
  savePreferences(polluted);
  assert.equal(storage.size,1);
  assert.deepEqual(JSON.parse([...storage.values()][0]),expected);
  assert.deepEqual(readPreferences(),expected);
});

test('native bridge receives sanitized preferences; native startup ignores extra fields',t=>{
  let message;
  globalThis.window={macInitialPreferences:polluted,webkit:{messageHandlers:{mac:{postMessage:value=>{message=value;}}}}};
  t.after(()=>{delete globalThis.window;});
  assert.deepEqual(readPreferences(),expected);
  savePreferences(polluted);
  assert.deepEqual(message,{op:'preferences',values:expected});
});

test('invalid enum, boolean, and numeric values fall back to defaults',()=>{
  assert.deepEqual(sanitizePreferences({theme:'bogus',width:0,sidebarOpen:'false',size:NaN,line:Infinity}), DEFAULT_PREFERENCES);
});
