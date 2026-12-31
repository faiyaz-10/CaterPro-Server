import { ObjectId } from 'mongodb';

export function userIdFilter(id) {
  const branches = [{ _id: String(id) }, { id: String(id) }];
  if (ObjectId.isValid(String(id))) branches.push({ _id: new ObjectId(String(id)) });
  return { $or: branches };
}
