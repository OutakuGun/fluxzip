'use strict';
// Job queue: runs engine operations, streams progress to the window, taskbar and notifications.
const path = require('path');
const E = require('./engine');

const MAX_PARALLEL = 2;

class Jobs {
  constructor({ send, onChange }) {
    this.send = send;
    this.onChange = onChange || (() => {});
    this.jobs = new Map();
    this.queue = [];
    this.running = 0;
    this.seq = 0;
  }

  pub(job) {
    const { ctx, timer, secret, ...rest } = job;
    return { ...rest, hasPassword: !!secret };
  }

  emit(job, force = false) {
    const now = Date.now();
    if (!force && job.lastEmit && now - job.lastEmit < 90) {
      if (!job.timer) job.timer = setTimeout(() => { job.timer = null; this.emit(job, true); }, 100);
      return;
    }
    job.lastEmit = now;
    this.send('job', this.pub(job));
    this.onChange(this);
  }

  add(kind, params) {
    const id = ++this.seq;
    const file = params.file || (params.sources && params.sources[0]) || '';
    const title = kind === 'compress'
      ? `${params.name || path.basename(file)}.${params.ext || params.format}`
      : path.basename(file);
    const job = {
      id, kind, title, params: { ...params, password: undefined }, secret: params.password || '',
      status: 'queued', progress: 0, message: '排队中', createdAt: Date.now(),
    };
    this.jobs.set(id, job);
    this.queue.push(job);
    this.emit(job, true);
    this.pump();
    return id;
  }

  pump() {
    while (this.running < MAX_PARALLEL && this.queue.length) {
      const job = this.queue.shift();
      if (job.status !== 'queued') continue;
      this.running += 1;
      this.exec(job).finally(() => {
        this.running -= 1;
        this.pump();
        this.onChange(this);
      });
    }
  }

  async exec(job) {
    const ctx = E.createContext((v, msg) => {
      if (typeof v === 'number') job.progress = v;
      if (msg) job.message = msg;
      this.emit(job);
    });
    job.ctx = ctx;
    job.status = 'running';
    job.startedAt = Date.now();
    job.message = '准备中';
    this.emit(job, true);
    const params = { ...job.params, password: job.secret || undefined };
    try {
      let r;
      if (job.kind === 'extract') r = await E.extract(ctx, params);
      else if (job.kind === 'compress') r = await E.compress(ctx, params);
      else r = await E.test(ctx, params);
      job.status = 'done';
      job.progress = 1;
      job.output = r.output || null;
      job.outSize = r.size || 0;
      job.message = r.message || (job.kind === 'extract' ? '解压完成' : job.kind === 'compress' ? '压缩完成' : '校验通过');
    } catch (e) {
      if (ctx.cancelled || e.code === 'CANCELLED') { job.status = 'canceled'; job.message = '已取消'; }
      else if (e.code === 'NEED_PASSWORD' || e.code === 'BAD_PASSWORD') { job.status = 'needpass'; job.message = e.message; job.errorCode = e.code; }
      else { job.status = 'error'; job.message = e.message || String(e); job.detail = e.detail || ''; job.errorCode = e.code || 'FAILED'; }
    }
    job.endedAt = Date.now();
    job.ctx = null;
    job.secret = job.status === 'done' ? '' : job.secret;
    this.emit(job, true);
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (!job) return;
    if (job.status === 'queued') { job.status = 'canceled'; job.message = '已取消'; this.emit(job, true); return; }
    if (job.ctx) job.ctx.cancel();
  }

  retry(id, password) {
    const job = this.jobs.get(id);
    if (!job) return null;
    this.jobs.delete(id);
    this.send('job-removed', id);
    return this.add(job.kind, { ...job.params, password: password !== undefined ? password : job.secret });
  }

  remove(id) {
    const job = this.jobs.get(id);
    if (job && (job.status === 'running' || job.status === 'queued')) return;
    this.jobs.delete(id);
    this.send('job-removed', id);
    this.onChange(this);
  }

  clearFinished() {
    for (const [id, j] of this.jobs) {
      if (!['running', 'queued'].includes(j.status)) { this.jobs.delete(id); this.send('job-removed', id); }
    }
    this.onChange(this);
  }

  list() {
    return [...this.jobs.values()].map((j) => this.pub(j));
  }

  activeProgress() {
    const act = [...this.jobs.values()].filter((j) => j.status === 'running' || j.status === 'queued');
    if (!act.length) return null;
    const known = act.filter((j) => j.progress >= 0);
    if (!known.length) return 2; // indeterminate
    return known.reduce((s, j) => s + j.progress, 0) / act.length;
  }
}

module.exports = Jobs;
