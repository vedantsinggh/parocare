import { describe, expect, it } from 'vitest';

import { csvDocument, csvEscape } from '../src/modules/reporting/presentation/csv.js';
import { isVerifiedCompletedVisit, MostFrequentCaregiverV1 } from '../src/modules/reporting/domain/continuity.js';

describe('continuity v1', () => {
  it('uses the maximum caregiver count once and excludes cancelled and unassigned visits from the numerator', () => {
    const result = new MostFrequentCaregiverV1().calculate({
      visits: [
        { clientId: 'client-a', caregiverId: 'caregiver-1', status: 'completed' },
        { clientId: 'client-a', caregiverId: 'caregiver-1', status: 'completed' },
        { clientId: 'client-a', caregiverId: 'caregiver-2', status: 'completed' },
        { clientId: 'client-a', caregiverId: null, status: 'completed' },
        { clientId: 'client-a', caregiverId: 'caregiver-2', status: 'cancelled' },
      ],
    });

    expect(result.methodology).toBe('most_frequent_caregiver');
    expect(result.version).toBe('v1');
    expect(result.rows).toEqual([{
      clientId: 'client-a',
      completedVisits: 4,
      assignedCompletedVisits: 3,
      maxCaregiverVisits: 2,
      continuityRate: 50,
    }]);
  });

  it('handles ties and omits clients with no completed visits', () => {
    const result = new MostFrequentCaregiverV1().calculate({
      visits: [
        { clientId: 'tie', caregiverId: 'a', status: 'completed' },
        { clientId: 'tie', caregiverId: 'b', status: 'completed' },
        { clientId: 'empty', caregiverId: 'a', status: 'scheduled' },
        { clientId: 'empty', caregiverId: null, status: 'cancelled' },
      ],
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.maxCaregiverVisits).toBe(1);
    expect(result.rows[0]?.continuityRate).toBe(50);
  });
});

describe('CSV escaping', () => {
  it('protects formula prefixes and escapes delimiters, quotes and newlines', () => {
    expect(csvEscape('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvEscape('  @danger')).toBe("'  @danger");
    expect(csvEscape('plain "text", here')).toBe('"plain ""text"", here"');
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"');
  });

  describe('verified continuity source', () => {
    it('excludes pending and needs-review visits while allowing clean or reviewed work', () => {
      const base = {
        clientId: 'client',
        caregiverId: 'caregiver',
        status: 'completed' as const,
        verificationAction: null,
      };
      expect(isVerifiedCompletedVisit({ ...base, state: 'clean' })).toBe(true);
      expect(isVerifiedCompletedVisit({ ...base, state: 'reviewed', verificationAction: 'accepted' })).toBe(true);
      expect(isVerifiedCompletedVisit({ ...base, state: 'pending' })).toBe(false);
      expect(isVerifiedCompletedVisit({ ...base, state: 'needsReview' })).toBe(false);
      expect(isVerifiedCompletedVisit({ ...base, state: 'reviewed', verificationAction: 'notWorked' })).toBe(false);
    });

    it('does not export through a silent 100-row cap', () => {
      const csv = csvDocument(
        ['Row'],
        Array.from({ length: 125 }, (_, index) => [index + 1]),
      );
      const dataRows = csv.trim().split('\r\n').slice(1);
      expect(dataRows).toHaveLength(125);
    });
  });

  it('adds a UTF-8 BOM and CRLF row endings', () => {
    expect(csvDocument(['Name', 'Count'], [['=x', 2]])).toBe(
      '\uFEFFName,Count\r\n\'=x,2\r\n',
    );
  });
});
