import { ObjectId } from 'mongodb';
export const newId = () => new ObjectId().toString();
export const objectId = (value) => ObjectId.isValid(value) ? new ObjectId(value) : null;
export const dateOrNull = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
export const cleanDoc = (doc) => {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: String(_id), ...rest };
};
