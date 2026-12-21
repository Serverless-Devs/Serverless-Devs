import { spawnSync } from 'child_process';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';

const cli = path.resolve(__dirname, '../bin/s');
const publish = 'Edition: 3.0.0\nType: Application\nName: demo\nVersion: 0.0.1\n';
const spec = 'edition: 3.0.0\nname: demo\nresources: {}\n';
let cwd: string;
let source: string;

beforeEach(() => {
  cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'devs-init-'));
  source = path.join(cwd, 'template');
  fs.outputFileSync(path.join(source, 'publish.yaml'), publish);
  fs.outputFileSync(path.join(source, 'src/s.yaml'), spec);
  fs.ensureDirSync(path.join(cwd, 'home'));
});

afterEach(() => fs.removeSync(cwd));

function init(uri: string, dest?: string) {
  const home = path.join(cwd, 'home');
  const args = [cli, 'init', 'project', '--uri', uri, '-y'];
  if (dest) args.push('-d', dest);
  const result = spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NODE_ENV: 'test', SystemRoot: process.env.SystemRoot },
    timeout: 10000,
  });
  if (result.error) throw result.error;
  return result;
}

function checkOriginal() {
  expect(fs.readFileSync(path.join(source, 'publish.yaml'), 'utf8')).toBe(publish);
  expect(fs.readFileSync(path.join(source, 'src/s.yaml'), 'utf8')).toBe(spec);
  expect(fs.readdirSync(cwd).filter(file => file.startsWith('.s-init-'))).toEqual([]);
}

test('init creates a project and preserves the local template', () => {
  expect(init('./template').status).toBe(0);
  expect(fs.readFileSync(path.join(cwd, 'project/s.yaml'), 'utf8')).toBe(spec);
  checkOriginal();
});

test('init extracts a ZIP without consuming it', () => {
  // Store-only archive containing publish.yaml and src/s.yaml from the fixture above.
  const bytes = Buffer.from(
    'UEsDBBQAAAAAAAAAIQBDGcYCOwAAADsAAAAMAAAAcHVibGlzaC55YW1sRWRpdGlvbjogMy4wLjAKVHlwZTogQXBwbGljYXRpb24KTmFtZTogZGVtbwpWZXJzaW9uOiAwLjAuMQpQSwMEFAAAAAAAAAAhAOpPStkoAAAAKAAAAAoAAABzcmMvcy55YW1sZWRpdGlvbjogMy4wLjAKbmFtZTogZGVtbwpyZXNvdXJjZXM6IHt9ClBLAQIUAxQAAAAAAAAAIQBDGcYCOwAAADsAAAAMAAAAAAAAAAAAAACAAQAAAABwdWJsaXNoLnlhbWxQSwECFAMUAAAAAAAAACEA6k9K2SgAAAAoAAAACgAAAAAAAAAAAAAAgAFlAAAAc3JjL3MueWFtbFBLBQYAAAAAAgACAHIAAAC1AAAAAAA=',
    'base64',
  );
  const archive = path.join(cwd, 'template.zip');
  fs.writeFileSync(archive, bytes);
  expect(init(archive).status).toBe(0);
  expect(fs.readFileSync(path.join(cwd, 'project/s.yaml'), 'utf8')).toBe(spec);
  expect(fs.readFileSync(archive)).toEqual(bytes);
  checkOriginal();
});

test.each(['publish.yaml', 'src'])('init refuses an incomplete template missing %s', missing => {
  fs.removeSync(path.join(source, missing));
  const marker = path.join(cwd, 'project/keep.txt');
  fs.outputFileSync(marker, 'existing project');
  expect(init(source).status).toBe(1);
  expect(fs.readFileSync(marker, 'utf8')).toBe('existing project');
  expect(fs.readdirSync(source)).toEqual([missing === 'src' ? 'publish.yaml' : 'src']);
  expect(fs.readdirSync(cwd).filter(file => file.startsWith('.s-init-') || file.startsWith('project_'))).toEqual([]);
});

test.each(['template', 'template/nested/project', '.'])('init rejects overlapping destination %s', relative => {
  const result = init(source, path.join(cwd, relative));
  expect(result.status).toBe(1);
  expect(result.stdout + result.stderr).toMatch(/must not overlap/);
  expect(fs.readdirSync(source).sort()).toEqual(['publish.yaml', 'src']);
  checkOriginal();
});

if (process.platform !== 'win32') {
  test('init rejects a destination inside a symlink to the template', () => {
    const alias = path.join(cwd, 'alias');
    fs.symlinkSync(source, alias, 'dir');
    const result = init(source, path.join(alias, 'nested/project'));
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/must not overlap/);
    checkOriginal();
  });
}
