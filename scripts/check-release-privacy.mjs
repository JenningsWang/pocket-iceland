import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, lstatSync, readdirSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const problems=[];
const sensitiveNames=/^(?:\.env(?:\..+)?|\.gitmodules|\.gitconfig|\.git-credentials|\.npmrc|\.netrc|\.aws|\.ssh|\.codex|\.agents|id_(?:rsa|ed25519)(?:\.pub)?|credentials\.json|bookings?\.json|booking-records\.js)$/i;
const privateFileTypes=/\.(?:pem|pfx|p12|key|sqlite3?|db|bundle|zip|7z|har|bak)$/i;
const signatures=[
  ['private itinerary runtime',/\bICELAND_(?:TRIP(?:_EN)?|BOOKINGS|DEFAULT_BOOKINGS)\b|\biceland-winter-\d{4}\b|\bdata-aa-stay-note\b/],
  ['machine-specific path',/(?:[A-Z]:[\\/]Users[\\/]|(?<![\w./-])\/(?:Users|home)\/|file:\/{2,3}(?:Users|home)\/)[^\s\x22'<>\\/]+[\\/]/i],
  ['GitHub access token',/\b(?:gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['cloud access key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['private key material',/-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['credential embedded in a URL',/https?:\/\/[^\s\x22'\/<>@:]+:[^\s\x22'\/<>@]+@[a-z0-9.-]+/i],
  ['hard-coded deployment credential',/(?:api[_-]?key|access[_-]?token|client[_-]?secret|deploy[_-]?token)\s*[:=]\s*['\x22][A-Za-z0-9_./+=-]{20,}['\x22]/i]
];

function inspectJson(value,file) {
  if (!value || typeof value!=='object') return;
  if (value.app==='iceland-aa' && ('ledgerId' in value || 'expenses' in value)) problems.push(file+' contains a ledger backup');
  for (const [key,child] of Object.entries(value)) {
    if (/^(?:guestNames?|bookingReference|confirmationNumber|hotelName|reservationId)$/i.test(key)) problems.push(file+' contains a reservation field');
    inspectJson(child,file);
  }
}

function inspectTree(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const location=path.join(dir,entry.name);
    const relative=path.relative(root,location).replaceAll('\\','/');
    if (relative==='.git' || (entry.isDirectory() && entry.name==='node_modules')) continue;
    if (entry.isSymbolicLink() || entry.name==='.git' || sensitiveNames.test(entry.name) || privateFileTypes.test(entry.name)) {
      problems.push(relative+' has excluded provenance, credentials or private-file type');continue;
    }
    if (entry.isDirectory()) {inspectTree(location);continue;}
    if (!entry.isFile()) {problems.push(relative+' is an unexpected file type');continue;}
    const bytes=readFileSync(location);
    if (bytes.includes(0)) {problems.push(relative+' is an unreviewed binary asset');continue;}
    const text=bytes.toString('utf8');
    for (const [reason,pattern] of signatures) if (pattern.test(text)) problems.push(relative+' contains '+reason);
    if (entry.name.endsWith('.json')) inspectJson(JSON.parse(text),relative);
  }
}

function checkDist(){
  const dir=path.join(root,'dist');
  const names=['iceland-aa-ledger.html','index.html'];
  assert.deepEqual(readdirSync(dir).sort(),names,'Build first. The public output must contain exactly the atlas and the standalone ledger.');
  for (const name of names) {
    const html=readFileSync(path.join(dir,name),'utf8');
    const required=['pocket-iceland-aa-v1','Iceland AA ledger contributors'];
    if (name==='index.html') required.push('Natural Earth','Vegir','2026-10-26','creativecommons.org/licenses/by/4.0','Byggt á gögnum frá Ferðamálastofu.','OpenStreetMap contributors','Volodymyr Agafonkin','CloudMade');
    for (const notice of required) if (!html.includes(notice)) problems.push(name+' lacks a required source, date, license or ledger marker: '+notice);
    for (const match of html.matchAll(/<script\b([^>]*)>[\s\S]*?<\/script>/gi)) if (/\bsrc\s*=/i.test(match[1])) problems.push(name+' has an external script dependency');
  }
}

// Use --initial before the first publication. Ordinary release checks also run
// in clones with remotes and commit history.
function checkInitialRepository(){
  const metadata=path.join(root,'.git');
  if (!existsSync(metadata)) {console.log('No local Git repository or remotes.');return;}
  assert.ok(lstatSync(metadata).isDirectory(),'A new project should have its own Git directory.');
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
  assert.equal(git('remote'),'','The initial local repository has a configured remote.');
  assert.ok(!existsSync(path.join(metadata,'objects','info','alternates')),'Git object storage references another repository.');
  assert.ok(Number(git('rev-list','--all','--count'))<=1,'The initial tree has more than one reachable commit.');
  assert.ok(!/unreachable (?:commit|tag|tree|blob)/.test(git('fsck','--full','--no-reflogs','--unreachable')),'Unreachable historical objects are present.');
  console.log('Initial Git repository has no remotes, alternate object store or earlier history.');
}

inspectTree(root);
checkDist();
if (process.argv.includes('--initial')) checkInitialRepository();
if (problems.length) throw new Error([...new Set(problems)].join('\n'));
console.log('Release check passed for source, local-data signatures, attribution and both offline HTML files.');
