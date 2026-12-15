/**
 * @file Serverless Framework plugin that prefetches and runs the Checkov image around packaging.
 */
import { exec as execCallback } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import type Serverless from 'serverless';

import type Plugin from 'serverless/classes/Plugin';

const exec = promisify(execCallback);

class ServerlessCheckovPlugin implements Plugin {
  public hooks: Record<string, () => Promise<void>> = {};
  public readonly pluginName: string = 'serverless-checkov-plugin';
  private pullImagePromise?: Promise<{
    stdout: string;
    stderr: string;
  }>;

  constructor(
    private readonly serverless: Serverless,
    _options: Record<string, string>,
    private readonly logging: Plugin.Logging,
    private readonly image: string,
  ) {
    this.hooks = {
      'before:package:initialize': async () => this.pullImage(),
      'before:package:finalize': this.runCheckov.bind(this),
    };
  }

  private pullImage() {
    this.logging.log.info('Prefetching Checkov image');
    try {
      const command = `docker pull ${this.image}`;
      this.logging.log.debug(`Command to execute is ${command}`);
      this.pullImagePromise = exec(command);
    } catch (error) {
      this.logging.log.error('Failed to pull Checkov image.');
      throw error;
    }
  }

  private async runCheckov(): Promise<void> {
    const templatePath = path.join(
      this.serverless.config.servicePath,
      '.serverless',
    );
    this.logging.log.info('Running Checkov analysis');

    try {
      const execDockerPull = await this.pullImagePromise;
      if (execDockerPull) {
        if (execDockerPull.stderr) {
          this.logging.log.warning(`Error: ${execDockerPull.stderr}`);
        }
        this.logging.log.info(execDockerPull.stdout);
        this.logging.log.info('Checkov image pulled successfully.');

        const command = `docker run --rm --volume=${templatePath}:/tmp/sls bridgecrew/checkov --quiet --soft-fail --file /tmp/sls/cloudformation-template-create-stack.json`;
        this.logging.log.debug(`Command to execute is ${command}`);
        const execDockerRun = await exec(command);

        if (execDockerRun.stderr) {
          this.logging.log.warning(`Error: ${execDockerRun.stderr}`);
        }

        this.logging.log.warning(execDockerRun.stdout);
        this.logging.log.success('Checkov analysis completed successfully.');
      } else {
        throw new Error('No prefeched image was found');
      }
    } catch (error) {
      this.logging.log.error('Failed to run Checkov analysis.');
      throw error;
    }
  }
}

export default ServerlessCheckovPlugin;
