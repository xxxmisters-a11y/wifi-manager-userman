import { RouterOSAPI } from 'node-routeros';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

interface UMConnectionOptions {
  host: string;
  user: string;
  password: string;
  port: number;
  tls: boolean;
}

interface CreateUserInput {
  username: string;
  password: string;
  profile: string;
  customer?: string;
  sharedUsers?: number;
  disabled?: boolean;
  comment?: string;
}

interface UMUser {
  '.id': string;
  username: string;
  password?: string;
  'actual-profile'?: string;
  customer?: string;
  disabled?: string;
  comment?: string;
  'last-seen'?: string;
  [key: string]: string | undefined;
}

class UserManagerService {
  private conn: RouterOSAPI | null = null;
  private connecting: Promise<void> | null = null;
  private opts: UMConnectionOptions;

  constructor(opts: UMConnectionOptions) {
    this.opts = opts;

    // Cegah crash jika RosException tidak tertangkap di dalam library
    process.on('uncaughtException', (err) => {
      logger.error({ err }, 'Uncaught exception (guard)');
    });
    process.on('unhandledRejection', (reason) => {
      logger.error({ reason }, 'Unhandled rejection (guard)');
    });
  }

  private async ensureConnected(): Promise<void> {
    if (this.conn && this.conn.connected) return;
    if (this.connecting) return this.connecting;

    this.connecting = (async () => {
      const options: any = {
        host: this.opts.host,
        user: this.opts.user,
        password: this.opts.password,
        port: this.opts.port,
        timeout: 10,
      };

      // Hanya sertakan opsi tls jika benar-benar diaktifkan
      if (this.opts.tls === true) {
        options.tls = { rejectUnauthorized: false };
      }

      logger.info(
        { host: this.opts.host, port: this.opts.port, tls: this.opts.tls },
        'MikroTik connecting...'
      );

      try {
        const conn = new RouterOSAPI(options);

        // Tangkap error pada stream socket agar tidak jadi uncaught exception
        (conn as any).on?.('error', (err: unknown) => {
          logger.error({ err }, 'MikroTik socket error (event)');
        });

        await conn.connect();
        this.conn = conn;
        logger.info({ host: this.opts.host, port: this.opts.port }, 'MikroTik connected');
      } catch (err: any) {
        this.conn = null;
        logger.error(
          {
            err,
            message: err?.message,
            errno: err?.errno,
            code: err?.code,
            stack: err?.stack,
          },
          'MikroTik connection failed'
        );
        throw new AppError(
          `Gagal terhubung ke MikroTik: ${err?.message || err?.code || 'unknown error'}`,
          502
        );
      } finally {
        this.connecting = null;
      }
    })();

    return this.connecting;
  }

  private async write(command: string, params: string[] = []): Promise<any> {
    await this.ensureConnected();
    try {
      return await this.conn!.write(command, params);
    } catch (err: any) {
      logger.warn(
        { err, message: err?.message, command },
        'MikroTik write failed, retrying once'
      );
      this.conn = null;
      await this.ensureConnected();
      try {
        return await this.conn!.write(command, params);
      } catch (err2: any) {
        logger.error(
          { err: err2, message: err2?.message, command },
          'MikroTik write failed after retry'
        );
        throw new AppError(
          `Gagal mengeksekusi perintah MikroTik: ${err2?.message || 'unknown'}`,
          502
        );
      }
    }
  }

  async disconnect(): Promise<void> {
    if (this.conn?.connected) {
      try {
        await this.conn.close();
      } catch (err) {
        logger.warn({ err }, 'Error saat menutup koneksi MikroTik');
      }
      this.conn = null;
    }
  }

  // ===== Profiles =====
  async listProfiles(): Promise<any[]> {
    return this.write('/tool/user-manager/profile/print');
  }

  async findProfile(name: string): Promise<any | null> {
    const rows = await this.write('/tool/user-manager/profile/print', [`?name=${name}`]);
    return rows.length > 0 ? rows[0] : null;
  }

  async profileExists(name: string): Promise<boolean> {
    return (await this.findProfile(name)) !== null;
  }

  async createProfile(input: { name: string; validity?: string; owner?: string }): Promise<void> {
    const params = [`=name=${input.name}`];
    if (input.validity) params.push(`=validity=${input.validity}`);
    if (input.owner) params.push(`=owner=${input.owner}`);
    await this.write('/tool/user-manager/profile/add', params);
  }

  async removeProfile(name: string): Promise<void> {
    const profile = await this.findProfile(name);
    if (profile) {
      await this.write('/tool/user-manager/profile/remove', [`=.id=${profile['.id']}`]);
    }
  }

  // ===== Limitations =====
  async createLimitation(input: {
    name: string;
    rateLimitRx?: string;
    rateLimitTx?: string;
    uptimeLimit?: string;
    transferLimit?: string;
  }): Promise<void> {
    const params = [`=name=${input.name}`];
    if (input.rateLimitRx) params.push(`=rate-limit-rx=${input.rateLimitRx}`);
    if (input.rateLimitTx) params.push(`=rate-limit-tx=${input.rateLimitTx}`);
    if (input.uptimeLimit) params.push(`=uptime-limit=${input.uptimeLimit}`);
    if (input.transferLimit) params.push(`=transfer-limit=${input.transferLimit}`);
    await this.write('/tool/user-manager/profile/limitation/add', params);
  }

  async linkProfileLimitation(profile: string, limitation: string): Promise<void> {
    await this.write('/tool/user-manager/profile-limitation/add', [
      `=profile=${profile}`,
      `=limitation=${limitation}`,
    ]);
  }

  // ===== Users =====
  async findUser(username: string): Promise<UMUser | null> {
    const rows = await this.write('/tool/user-manager/user/print', [`?username=${username}`]);
    return rows.length > 0 ? (rows[0] as UMUser) : null;
  }

   async createUser(input: CreateUserInput): Promise<UMUser> {
    // Cek duplikat dulu (idempoten)
    const existing = await this.findUser(input.username);
    if (existing) {
      throw new AppError(`User "${input.username}" sudah ada di MikroTik`, 409);
    }

    // LANGKAH 1: Buat user tanpa profil
    const addParams = [
      `=username=${input.username}`,
      `=password=${input.password}`,
      `=customer=${input.customer ?? 'admin'}`,
      `=shared-users=${input.sharedUsers ?? 1}`,
    ];
    if (input.comment) addParams.push(`=comment=${input.comment}`);
    if (input.disabled) addParams.push('=disabled=yes');

    await this.write('/tool/user-manager/user/add', addParams);

    // LANGKAH 2: Pasang profil ke user
    await this.write('/tool/user-manager/user/create-and-activate-profile', [
      `=customer=${input.customer ?? 'admin'}`,
      `=profile=${input.profile}`,
      `=numbers=${input.username}`,
    ]);

    const user = await this.findUser(input.username);
    if (!user) throw new AppError('User gagal dibuat di MikroTik', 500);

    logger.info(
      { username: input.username, profile: input.profile },
      'UM user created & profile activated'
    );
    return user;
  }

  async setUserProfile(username: string, profile: string): Promise<void> {
    const user = await this.findUser(username);
    if (!user) throw new AppError('User tidak ditemukan di MikroTik', 404);
    await this.write('/tool/user-manager/user/create-and-activate-profile', [
      `=customer=${user.customer ?? 'admin'}`,
      `=profile=${profile}`,
      `=numbers=${username}`,
    ]);
  }

  async disableUser(username: string): Promise<void> {
    const user = await this.findUser(username);
    if (!user) throw new AppError('User tidak ditemukan di MikroTik', 404);
    await this.write('/tool/user-manager/user/set', [
      `=.id=${user['.id']}`,
      '=disabled=yes',
    ]);
    logger.info({ username }, 'UM user disabled');
  }

  async enableUser(username: string): Promise<void> {
    const user = await this.findUser(username);
    if (!user) throw new AppError('User tidak ditemukan di MikroTik', 404);
    await this.write('/tool/user-manager/user/set', [
      `=.id=${user['.id']}`,
      '=disabled=no',
    ]);
    logger.info({ username }, 'UM user enabled');
  }

  async removeUser(username: string): Promise<void> {
    const user = await this.findUser(username);
    if (!user) return;
    await this.write('/tool/user-manager/user/remove', [`=.id=${user['.id']}`]);
    logger.info({ username }, 'UM user removed');
  }

  async setUserPassword(username: string, password: string): Promise<void> {
    const user = await this.findUser(username);
    if (!user) throw new AppError('User tidak ditemukan di MikroTik', 404);
    await this.write('/tool/user-manager/user/set', [
      `=.id=${user['.id']}`,
      `=password=${password}`,
    ]);
  }

  // ===== Sessions =====
  async listActiveSessions(): Promise<any[]> {
    return this.write('/tool/user-manager/session/print', ['?active=yes']);
  }

  /** Semua sesi (termasuk riwayat) — dipakai mendeteksi voucher yang sudah dipakai */
  async listSessions(): Promise<any[]> {
    return this.write('/tool/user-manager/session/print');
  }
}

export const userManagerService = new UserManagerService({
  host: env.MIKROTIK_HOST,
  port: env.MIKROTIK_PORT,
  user: env.MIKROTIK_USER,
  password: env.MIKROTIK_PASSWORD,
  tls: env.MIKROTIK_TLS,
});