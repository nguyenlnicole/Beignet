'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const role = process.argv[2] || 'viewer'; if (!['host','viewer'].includes(role)) throw Error('Expected host or viewer');
const out = path.join(root, 'dist', 'BeignetRCD-'+require('../package.json').version+'-'+role+'-win32-x64');
if (fs.existsSync(out)) throw new Error('Output already exists. Choose a fresh output folder before packaging again.');
const electron = path.dirname(require('electron'));
fs.cpSync(electron, out, {recursive:true});
fs.renameSync(path.join(out,'electron.exe'), path.join(out,'BeignetRCD.exe'));
require('./brand-exe').brand(path.join(out,'BeignetRCD.exe'),path.join(root,'app','assets','app.ico'));
const app = path.join(out,'resources','app'); fs.mkdirSync(app,{recursive:true});
fs.cpSync(path.join(root,'app'),path.join(app,'app'),{recursive:true});
const renderer = path.join(app,'app','renderer.js');
const source = fs.readFileSync(renderer,'utf8');
if(!source.includes(";choose('viewer');")) throw Error('Missing role default');
fs.writeFileSync(renderer,source.replace(";choose('viewer');",";choose('"+role+"');"));
const pkg = require('../package.json'); delete pkg.devDependencies; delete pkg.scripts;
fs.writeFileSync(path.join(app,'package.json'),JSON.stringify(pkg,null,2));
for(const dependency of ['ws','koffi','@koromix/koffi-win32-x64']) {
  fs.cpSync(path.join(root,'node_modules',dependency),path.join(app,'node_modules',dependency),{recursive:true});
}
fs.copyFileSync(path.join(root,'README.md'),path.join(out,'START-HERE.md'));
fs.copyFileSync(path.join(root,'VALIDATION.md'),path.join(out,'VALIDATION.md'));
fs.writeFileSync(path.join(out,'Run-Local-Checks.cmd'),'@echo off\r\ncd /d "%~dp0"\r\n"%~dp0BeignetRCD.exe" --self-test\r\n');
console.log(out);

