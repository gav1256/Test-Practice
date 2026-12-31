// Writes the program's own name and icon into the Windows app file.
import fs from 'node:fs';
import * as R from 'resedit';
const [, , from, icon, to] = process.argv, exe = R.NtExecutable.from(fs.readFileSync(from)), res = R.NtExecutableResource.from(exe);
const ico = R.Data.IconFile.from(fs.readFileSync(icon)), g = R.Resource.IconGroupEntry.fromEntries(res.entries)[0];
R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, g.lang, ico.icons.map((i) => i.data));
const v = R.Resource.VersionInfo.fromEntries(res.entries)[0]; v.setFileVersion(1, 2, 0, 0, 1033); v.setProductVersion(1, 2, 0, 0, 1033);
v.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: 'Practice Test', FileDescription: 'Practice Test', InternalName: 'Practice Test', OriginalFilename: 'Practice Test.exe', CompanyName: '', LegalCopyright: '' });
v.outputToResourceEntries(res.entries); res.outputResource(exe); fs.writeFileSync(to, Buffer.from(exe.generate()));
