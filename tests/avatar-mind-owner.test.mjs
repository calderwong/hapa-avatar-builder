import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {AvatarMindOwner} from '../server/avatar-mind-owner.mjs';
import {createAvatarScaffold,upsertAvatarMind} from '../src/domain/avatar.js';

test('actual owner process commits once; visual card stores reference; stale edit and missing owner fail closed',
  {skip:!process.env.HAPA_SECOND_BRAIN_TEST_ROOT},async()=>{
  const root=process.env.HAPA_SECOND_BRAIN_TEST_ROOT;
  const temp=await mkdtemp(path.join(tmpdir(),'builder-owner-'));let fixture;
  try{
    const setup=`import sys,json,sqlite3\nfrom pathlib import Path\nsys.path.insert(0,sys.argv[1])\nfrom test_avatar_memory import AvatarMemoryTests\nimport builder_memory as bm\nf=AvatarMemoryTests();f.setUp();f.provision_red()\ncon=sqlite3.connect(f.db);dest=sqlite3.connect(sys.argv[2]);con.backup(dest);dest.close();con.close()\nPath(sys.argv[3]).write_text(json.dumps(f.binding));Path(sys.argv[3]).chmod(0o600)\nf.doCleanups()`;
    execFileSync('/usr/bin/python3',['-B','-c',setup,root,path.join(temp,'owner.db'),path.join(temp,'access.json')],{timeout:10000});
    const config={contract:'hapa.builder-memory-service/v1',python:'/usr/bin/python3',script:path.join(root,'builder_memory.py'),
      db:path.join(temp,'owner.db'),accessFile:path.join(temp,'access.json'),avatarId:'red',namespaceId:'avatar:red'};
    const configPath=path.join(temp,'service.json');await writeFile(configPath,JSON.stringify(config),{mode:0o600});
    const owner=new AvatarMindOwner(configPath);
    await assert.rejects(new AvatarMindOwner(configPath,{authorize:()=>false}).config(),/mind_owner_local_access_required/);
    const base=createAvatarScaffold({id:'red',primaryName:'Red',names:['Red']});
    const empty=await owner.call(config,'snapshot',{namespace_id:'avatar:red',avatar_id:'red'});
    await owner.call(config,'replace',{namespace_id:'avatar:red',avatar_id:'red',operation_id:'seed',expected_revision:empty.owner.revision,mind:base.mind,occurred_at:base.updatedAt});
    const hydrated=await owner.read({avatars:[base]});const stale=structuredClone(hydrated);
    const next={avatars:[upsertAvatarMind(hydrated.avatars[0],{personaAnchor:{wants:'Keep the project unfinished until verified.'}})]};
    const persisted=await owner.write(next,{avatars:[base]});
    assert.equal(persisted.avatars[0].mind.canonicalOwner,'hapa-second-brain');
    assert.equal(persisted.avatars[0].mind.personaAnchor,undefined);
    const current=await owner.read(persisted);
    assert.equal(current.avatars[0].mind.personaAnchor.wants,'Keep the project unfinished until verified.');
    assert.deepEqual(next.avatars[0].mindOwner.revision,current.avatars[0].mindOwner.revision);
    await owner.write(next,persisted);
    assert.deepEqual((await owner.read(persisted)).avatars[0].mindOwner.revision,current.avatars[0].mindOwner.revision);
    stale.avatars[0]=upsertAvatarMind(stale.avatars[0],{personaAnchor:{wants:'Stale overwrite'}});
    await assert.rejects(owner.write(stale,persisted),/revision_conflict/);
    await rm(configPath);
    await assert.rejects(owner.read(persisted),/mind_owner_unavailable/);
    assert.equal((await readFile(path.join(temp,'access.json'),'utf8')).includes('fixture'),true);
  }finally{await rm(temp,{recursive:true,force:true});}
});
