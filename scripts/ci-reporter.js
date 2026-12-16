import { relative } from 'node:path';

// GitHub shows these lines as annotations on the run, readable without opening the log.
const clean = (text) => text.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
export default async function* report(source) {
  for await (const { type, data } of source) {
    if (type !== 'test:fail' || data.todo !== undefined || data.details?.error?.failureType === 'subtestsFailed') continue;
    const error = data.details?.error, cause = error?.cause ?? error;
    const file = relative(process.cwd(), data.file ?? '').replaceAll('\\', '/');
    yield `::error file=${file},line=${data.line ?? 1}::${clean(`${data.name}\n${cause?.stack ?? cause?.message ?? cause}`.slice(0, 1500))}\n`;
  }
}
