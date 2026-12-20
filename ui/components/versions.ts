import { dependencyVersions } from '../../src/domain/dependency-versions.js';
import type { Current, State } from '../../src/application/explorer.js';
import { $ } from '../dom.js';
import { escape, fmt } from '../presentation.js';

export function renderVersions(current: Current, state: State): void {
  const conflicts = dependencyVersions(current.target.build, state.scope);
  $('versions-caption').textContent =
    conflicts.length + ' packages with multiple identified versions';
  $('versions-list').innerHTML =
    conflicts
      .map(
        (conflict, index) =>
          '<article class="opportunity"><div><h3>' +
          escape(conflict.name) +
          '</h3>' +
          conflict.versions
            .map(
              (version, versionIndex) =>
                '<p><strong>' +
                escape(version.version) +
                '</strong> · ' +
                fmt(version.largestRouteBytes) +
                ' largest route attribution · ' +
                escape(version.routes.join(', ')) +
                ' <button class="text-button" data-version-package="' +
                index +
                '" data-version-index="' +
                versionIndex +
                '">Inspect</button></p>',
            )
            .join('') +
          (conflict.unversionedRoutes.length
            ? '<p>Version unavailable on ' + escape(conflict.unversionedRoutes.join(', ')) + '</p>'
            : '') +
          '</div></article>',
      )
      .join('') ||
    '<p class="empty">No multiple-version packages identified in the supplied paths.</p>';
}
