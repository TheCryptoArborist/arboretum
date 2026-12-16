// Synthetic future transaction responses for browser tests. Never served to users.
import fs from 'node:fs';
import { bcs } from '@mysten/sui/bcs';
import { createCareFixtures, careFieldsResponse } from './care-fixtures.mjs';
const f = await createCareFixtures({ gasMode: 'address', validity: true });
const cases = Object.fromEntries(['rollover','plant','water','claim'].map(action => {
  const x = f[action];
  const effects = bcs.TransactionEffects.serialize({ V2: { status:{Success:true}, executedEpoch:'1337',
    gasUsed:{computationCost:'0',storageCost:'0',storageRebate:'0',nonRefundableStorageFee:'0'},
    transactionDigest:x.digest, gasObjectIndex:null, eventsDigest:null, dependencies:[], lamportVersion:'1',
    changedObjects:[], unchangedConsensusObjects:[], auxDataDigest:null } }).toBase64();
  return [action, { walletResult:{digest:x.digest,bytes:x.confirmation.data.transaction.transactionBcs,effects,signature:'AA=='}, now:x.now, inputs:x.inputs, proof:x.proof, fields:x.fieldResponse ?? (action === 'claim' ? careFieldsResponse(x.state, f.water.fieldOutputs) : null),
    simulation:x.simulation, confirmation:x.confirmation, digest:x.digest }];
}));
fs.writeFileSync(new URL('../../../controlled-player-browser-fixtures.json', import.meta.url), JSON.stringify(cases));
console.log('Wrote synthetic browser cases; no network or wallet calls.');
