import {recordIncidents} from './device-incidents.mjs';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { cpus, freemem, hostname, platform, totalmem } from 'node:os';
import { join } from 'node:path';

const linuxScript = (diskPath = '/') => `set -e
export LC_ALL=C
cpu() {
  awk '/^cpu / {for(i=2;i<=9;i++) total+=$i; print total,$5+$6; exit}' /proc/stat
}
set -- $(cpu)
first_total=$1
first_idle=$2
sleep 1
set -- $(cpu)
awk -v delta="$(($1-first_total))" -v idle="$(($2-first_idle))" '
  BEGIN {if(delta<=0) exit 1; printf "%.0f ",100*(1-idle/delta)}'
awk '/^MemTotal:/ {total=$2} /^MemAvailable:/ {free=$2; found=1}
  END {if(total<=0 || !found) exit 1; printf "%.0f %.0f ",1024*(total-free),1024*total}' /proc/meminfo
df -kP ${JSON.stringify(diskPath)} | awk 'NR==2 && $2>0 {printf "%.0f %.0f\\n",1024*($2-$4),1024*$2}'
`;

const macScript = (diskPath = '/System/Volumes/Data') => `set -e
export LC_ALL=C
top -l 2 -s 1 -n 0 | awk '/CPU usage/ && match($0,/[0-9.]+% idle/){idle=substr($0,RSTART,RLENGTH); found=1}
  END {if(!found) exit 1; printf "%.0f ",100-idle}'
vm_stat | awk -v total="$(sysctl -n hw.memsize)" '
  NR==1 && match($0,/[0-9]+ bytes/) {page=substr($0,RSTART,RLENGTH)}
  /^Pages (active|wired down|occupied by compressor):/ {used+=$NF}
  END {if(page<=0 || total<=0 || used<=0) exit 1; printf "%.0f %.0f ",used*page,total}'
df -kP ${JSON.stringify(diskPath)} | awk 'NR==2 && $2>0 {printf "%.0f %.0f\\n",1024*($2-$4),1024*$2}'
`;

const windowsScript = `$ErrorActionPreference = 'Stop'
$cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
$os = Get-CimInstance Win32_OperatingSystem
$disks = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Where-Object { $_.Size -gt 0 })
$diskTotal = [long](($disks | Measure-Object -Property Size -Sum).Sum)
$diskFree = [long](($disks | Measure-Object -Property FreeSpace -Sum).Sum)
if ($null -eq $cpu -or $os.TotalVisibleMemorySize -le 0 -or $diskTotal -le 0) { exit 1 }
'{0} {1} {2} {3} {4}' -f [int]$cpu,[long](1024*($os.TotalVisibleMemorySize-$os.FreePhysicalMemory)),[long](1024*$os.TotalVisibleMemorySize),[long]($diskTotal-$diskFree),$diskTotal
`;
const windowsCommand = 'powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand ' + Buffer.from(windowsScript, 'utf16le').toString('base64');

const INTERVAL_MS = 60_000;
const monitors = new Map();

export function createDeviceMonitor(sample) {
  let latest, pending;
  function refresh() {
    if (!pending) pending = sample().then(result => (latest = result)).finally(() => { pending = undefined; });
    return pending;
  }
  function read() {
    if (!latest?.at || Date.now() - latest.at > 2 * INTERVAL_MS) return refresh();
    return latest;
  }
  return { read, refresh };
}

function getMonitor(directory) {
  if (!monitors.has(directory)) monitors.set(directory, createDeviceMonitor(() => collect(directory)));
  return monitors.get(directory);
}

export function startDeviceMonitor(directory) {
  const { refresh } = getMonitor(directory);
  const tick = () => refresh().catch(() => {});
  void tick();
  const timer = setInterval(tick, INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}

export async function deviceSummary(directory, force = false) {
  return force ? getMonitor(directory).refresh() : getMonitor(directory).read();
}

export async function loadDeviceRegistry(directory) {
  const raw = await readFile(join(directory, 'devices.json'), 'utf8').then(JSON.parse).catch(() => null);
  if (Array.isArray(raw) && raw.length) {
    return raw.filter(d => d && typeof d.id === 'string' && typeof d.name === 'string');
  }
  return [{ id: 'local-host', name: hostname().replace(/\.local$/i, '') || 'Local Host', type: 'local', diskPath: '/' }];
}

async function sampleLocal(diskPath = '/') {
  if (platform() === 'linux') {
    return parseDeviceSample(await run('/bin/sh', [], linuxScript(diskPath)));
  }
  if (platform() === 'darwin') {
    const target = diskPath === '/' ? '/System/Volumes/Data' : diskPath;
    return parseDeviceSample(await run('/bin/sh', [], macScript(target)));
  }
  const total = totalmem();
  const used = total - freemem();
  const cpuList = cpus();
  const load = cpuList.length ? Math.min(100, Math.round((process.cpuUsage().user / 1e6) % 100)) : 0;
  return {
    cpu: load,
    memory: Math.round((100 * used) / total),
    disk: 0,
    memoryBytes: [used, total],
    diskBytes: [0, 1],
  };
}

async function collect(directory) {
  const list = await loadDeviceRegistry(directory);
  const devices = await Promise.all(list.map(async entry => {
    const { id, name, type = 'local', host, diskPath, mock } = entry;
    if (type === 'mock' && mock) {
      return { id, name, ...mock };
    }
    try {
      if (type === 'local' || !host) {
        const values = await sampleLocal(diskPath || '/');
        return { ...values, id, name };
      }
      const script = type === 'ssh-macos' ? macScript(diskPath || '/System/Volumes/Data')
        : type === 'ssh-linux' ? linuxScript(diskPath || '/')
        : null;
      const sshArgs = ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=4', '-o', 'ConnectionAttempts=1', host, script ? '/bin/sh -s' : windowsCommand];
      const values = parseDeviceSample(await run('ssh', sshArgs, script));
      return { ...values, id, name };
    } catch {
      return { id, name };
    }
  }));
  const sample = { devices, at: Date.now() };
  try { return { ...sample, events: await recordIncidents(directory, sample) }; }
  catch { return sample; }
}

function run(file, args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { encoding: 'utf8', timeout: 9500, maxBuffer: 4096 }, (error, stdout) => error ? reject(error) : resolve(stdout));
    child.stdin?.on('error', () => {});
    child.stdin?.end(input ?? '');
  });
}

export function parseDeviceSample(stdout) {
  const line = stdout.trim();
  if (!/^\d{1,3}( \d{1,16}){4}$/.test(line)) throw Error('Invalid device sample');
  const [cpu, memoryUsed, memoryTotal, diskUsed, diskTotal] = line.split(' ').map(Number);
  const valid = (used, total) => Number.isSafeInteger(total) && total > 0 && Number.isSafeInteger(used) && used <= total;
  if (cpu > 100 || !valid(memoryUsed, memoryTotal) || !valid(diskUsed, diskTotal)) throw Error('Invalid device sample');
  return {
    cpu,
    memory: Math.round((100 * memoryUsed) / memoryTotal),
    disk: Math.round((100 * diskUsed) / diskTotal),
    memoryBytes: [memoryUsed, memoryTotal],
    diskBytes: [diskUsed, diskTotal],
  };
}
