import { userManagerService } from './usermanager.service';
import { logger } from '../utils/logger';
import { AppError } from '../utils/AppError';

interface CreateFullProfileInput {
  profileName: string;
  validity: string;          // "1d", "7d", "30d", "1h", "30m"
  limitationName?: string;
  rateLimitRx?: string;
  rateLimitTx?: string;
  uptimeLimit?: string;
  transferLimit?: string;
}

export async function createFullProfile(input: CreateFullProfileInput) {
  if (await userManagerService.profileExists(input.profileName)) {
    throw new AppError(`Profil "${input.profileName}" sudah ada di MikroTik`, 409);
  }

  await userManagerService.createProfile({
    name: input.profileName,
    validity: input.validity,
  });

  const hasLimit =
    input.rateLimitRx || input.rateLimitTx || input.uptimeLimit || input.transferLimit;

  if (hasLimit) {
    const limitationName = input.limitationName ?? `${input.profileName}-limit`;
    await userManagerService.createLimitation({
      name: limitationName,
      rateLimitRx: input.rateLimitRx,
      rateLimitTx: input.rateLimitTx,
      uptimeLimit: input.uptimeLimit,
      transferLimit: input.transferLimit,
    });
    await userManagerService.linkProfileLimitation(input.profileName, limitationName);
  }

  logger.info({ profile: input.profileName }, 'Full profile created in UM');
}
