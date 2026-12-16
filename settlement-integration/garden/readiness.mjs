import { bcs, TypeTagSerializer } from '@mysten/sui/bcs';
import { deriveDynamicFieldID } from '@mysten/sui/utils';
import { canonicalAddress, moveFields, u64 } from '../model.mjs';

export const NFTREE_TYPE = '0xf6c6d439ea0da2f3e9ba79e4992a7a4c113215fbf54c442ac9020c315f953705::collection::NFT';
const idType = canonicalAddress('0x2') + '::object::ID';
const fieldType = canonicalAddress('0x2') + '::dynamic_field::Field<' + idType + ',u64>';
const check = (ok, message) => { if (!ok) throw Error(message); };

export const TREE_QUERY = `query PlayerTrees($owner:SuiAddress!,$cp:UInt53!,$after:String){
 checkpoint(sequenceNumber:$cp){sequenceNumber query{address(address:$owner){
 objects(first:20,after:$after,filter:{type:"${NFTREE_TYPE}"}){
 nodes{address contents{type{repr} json}}pageInfo{hasNextPage endCursor}}}}}}`;

export async function treePage(reader, snapshot, after = null) {
  const { owner, checkpoint: cp } = snapshot;
  const data = await reader.query(TREE_QUERY, { owner, cp, after });
  const page = data.checkpoint?.query?.address?.objects;
  check(data.checkpoint?.sequenceNumber === cp && Array.isArray(page?.nodes) &&
    typeof page.pageInfo?.hasNextPage === 'boolean', 'Incomplete NFTree page.');
  const seen = new Set();
  const trees = page.nodes.map(obj => {
    const id = canonicalAddress(obj.address);
    const fields = obj.contents?.json;
    check(id && !seen.has(id) && obj.contents.type.repr === NFTREE_TYPE &&
      canonicalAddress(fields?.id) === id, 'Unexpected NFTree identity.');
    seen.add(id);
    return { id, name: typeof fields.name === 'string' ? fields.name.slice(0, 70) : 'NFTree' };
  });
  const next = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  if (page.pageInfo.hasNextPage) check(trees.length && typeof next === 'string' && next && next !== after, 'NFTree pagination stalled.');
  return { trees, next };
}

export async function usedThisSeason(reader, snapshot, tree) {
  const { plantingIndex: parent, checkpoint, season } = snapshot;
  check(canonicalAddress(parent) && canonicalAddress(tree.id), 'The planting index is unavailable.');
  const key = deriveDynamicFieldID(parent, TypeTagSerializer.parseFromStr(idType), bcs.Address.serialize(tree.id).toBytes());
  const field = await reader.object(key, checkpoint);
  if (field === null) return false;
  const fields = moveFields(field);
  check(field.objectId === key && field.type.replace(/\s/g, '') === fieldType &&
    canonicalAddress(fields.name) === tree.id && canonicalAddress(fields.id) === key &&
    field.owner?.__typename === 'ObjectOwner', 'The NFTree planting record could not be verified.');
  const usedIn = u64(fields.value);
  check(usedIn <= season.seasonId && usedIn > 0n, 'Invalid NFTree season.');
  return usedIn === season.seasonId;
}

export function totals(rows) {
  let paid = 0n, points = 0n, count = 0, pending = 0;
  for (const { reward, digest } of rows) {
    if (reward.status === 'processed') pending++;
    if (!['paid', 'processed_zero'].includes(reward.status)) continue;
    check(digest && reward.paidMist != null && reward.eligibleGP != null, 'Receipt missing.');
    paid += u64(reward.paidMist);
    points += u64(reward.eligibleGP);
    count++;
  }
  return { paid, points, count, pending };
}

export function gardenSummary({ season, rows }) {
  const current = rows.filter(row => row.seasonId === String(season.seasonId));

  let title = 'Waiting for the next season';
  if (season.paused) title = 'Garden paused';
  else if (season.active) title = current.length ? 'Your growing Seeds' :
    'Growing season';
  else if (current.some(row => row.reward.processable)) title = 'Review your reward';
  else if (current.length && current.every(row => ['paid', 'processed_zero'].includes(row.reward.status))) title = 'Season complete';
  else if (current.some(row => row.reward.status === 'processed')) title = 'Waiting for a reward receipt';
  else if (season.frozen) title = 'Growing period ended';
  return { current, title };
}
