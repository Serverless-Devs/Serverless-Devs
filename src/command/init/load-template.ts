import fs from 'fs-extra';
import path from 'path';
import loadApplication from '@serverless-devs/load-application';

function contains(parent: string, child: string) {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

// The output may not exist yet, but an existing parent can be a symlink.
function resolveOutput(output: string): string {
  if (fs.existsSync(output)) return fs.realpathSync(output);
  const parent = path.dirname(output);
  if (parent === output) throw new Error('Cannot resolve the project directory');
  return path.join(resolveOutput(parent), path.basename(output));
}

export default async function loadTemplate(template: string, options: Parameters<typeof loadApplication>[1]) {
  const { uri, dest, projectName } = options;
  if (!uri || !fs.existsSync(uri)) return loadApplication(template, options);
  if (!projectName) throw new Error('Specify a project directory with -d when using a local template');

  const source = fs.realpathSync(uri);
  const target = path.join(dest, projectName);
  const output = resolveOutput(target);
  if (contains(source, output) || contains(output, source) || contains(target, uri) || contains(uri, target)) {
    throw new Error('The local template and project directory must not overlap');
  }

  const stat = fs.statSync(source);
  const isDirectory = stat.isDirectory();
  if (!isDirectory && (!stat.isFile() || !uri.toLowerCase().endsWith('.zip'))) {
    throw new Error('The local template must be a directory or a ZIP file');
  }

  // Templates with a preInit hook may generate these files dynamically.
  if (isDirectory && !fs.existsSync(path.join(source, 'hook'))) {
    if (!fs.existsSync(path.join(source, 'publish.yaml')) || !fs.existsSync(path.join(source, 'src'))) {
      throw new Error('The local template needs publish.yaml and a src directory');
    }
  }

  // The bundled downloader moves local directories and deletes ZIPs after extraction.
  // Pass it a disposable copy on the same volume, never the caller's original.
  const parent = path.dirname(output);
  await fs.ensureDir(parent);
  const scratch = await fs.mkdtemp(path.join(parent, '.s-init-'));
  try {
    const copy = path.join(scratch, isDirectory ? 'template' : 'template.zip');
    await fs.copy(source, copy);
    return await loadApplication(template, { ...options, uri: copy });
  } finally {
    await fs.remove(scratch);
  }
}
