import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Transmission } from '../client/src/radio.js';

test('radio hangover holds through syllable gaps and triggers one edge per utterance',()=>{
 const tx=new Transmission();assert.equal(tx.update(0,0),false);assert.equal(tx.update(.04,50),true);
 for(const [rms,time] of [[.01,100],[.025,200],[0,300],[.05,400],[0,600]])assert.equal(tx.update(rms,time),false);
 assert.equal(tx.update(0,681),true);assert.equal(tx.active,false);assert.equal(tx.update(0,1000),false);assert.equal(tx.update(.04,1100),true);tx.reset();assert.equal(tx.active,false);
});
