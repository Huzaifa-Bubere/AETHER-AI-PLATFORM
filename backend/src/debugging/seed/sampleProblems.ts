/**
 * Sample Debugging Round problems. Inserted only by the seed service — the
 * frontend never hardcodes any problem, test case or code content.
 */
import { DEFAULT_CRITERIA } from '../constants';

const evaluationConfig = (overrides: Record<string, unknown> = {}) => ({
  criteria: DEFAULT_CRITERIA.map(c => ({ ...c })),
  maxMarks: 100,
  hintsEnabled: true,
  hintPenaltyMarks: 5,
  hintsVisibleAfterSubmission: true,
  showBugCount: true,
  showBugCategories: false,
  showBuggyCodeAfterSubmit: true,
  showUserCodeAfterSubmit: true,
  showBugDescriptionsAfterSubmit: true,
  showReferenceSolutionAfterSubmit: true,
  aiFeedbackEnabled: true,
  runLimit: 20,
  timeoutMs: 5000,
  maxSourceBytes: 50000,
  passingPercentage: 40,
  responseTimeoutMs: 2000,
  ...overrides,
});

type TestVisibility = 'public' | 'hidden';
type TestGroup = 'normal' | 'edge' | 'boundary' | 'performance' | 'custom';

const tc = (
  label: string,
  visibility: TestVisibility,
  group: TestGroup,
  input: string,
  expectedOutput: string,
  weight = 1,
) => ({ label, visibility, group, input, expectedOutput, validationMode: 'exact' as const, weight, timeoutMs: 0 });

const hint = (text: string, penaltyMarks = 5, availableAfterMinutes = 0) => ({
  text,
  penaltyMarks,
  availableAfterMinutes,
  isActive: true,
});

const bug = (
  bugId: string,
  category: string,
  severity: string,
  description: string,
  expectedCorrection: string,
  lineStart: number,
  lineEnd: number,
  file: string,
  internalExplanation = '',
) => ({
  bugId,
  category,
  severity,
  description,
  internalExplanation,
  file,
  lineStart,
  lineEnd,
  expectedCorrection,
  marks: 0,
});

export const SAMPLE_PROBLEMS: any[] = [
  // 1 ── Second Largest Element (Python, Easy)
  {
    slug: 'second-largest-element',
    title: 'Second Largest Element',
    shortDescription: 'Fix a function that returns the second-largest distinct value in an array.',
    problemStatement:
      'The function second_largest(arr) should return the second-largest distinct element in the array. It currently sorts the array in place and returns arr[-2]. This fails when duplicates exist, and it crashes or returns a wrong value when the array has fewer than two distinct elements.',
    expectedBehavior:
      'Read a JSON array from standard input. Print the second-largest distinct element. If the array has fewer than two distinct values, print None. Do not modify the input array.',
    inputFormat: 'One line containing a JSON array of integers (may be empty, e.g. [1, 2, 3]).',
    outputFormat: 'The second-largest distinct integer, or None when fewer than two distinct values exist.',
    constraints: ['0 <= arr.length <= 100000', '-1000000000 <= arr[i] <= 1000000000', 'Do not rely on modifying the original array.'],
    instructions: ['Fix the buggy function. Keep the input/output contract unchanged.', 'Run the visible tests, then submit your fix.'],
    examples: [
      { input: '[1, 2, 3]', output: '2', explanation: 'Distinct values sorted descending: 3, 2, 1.' },
      { input: '[2, 2, 1]', output: '1', explanation: 'Duplicates do not count as separate values.' },
      { input: '[4, 4]', output: 'None', explanation: 'Only one distinct value exists.' },
    ],
    difficulty: 'Easy',
    category: 'Arrays',
    tags: ['arrays', 'sorting', 'duplicates', 'edge-cases'],
    problemType: 'logical',
    estimatedMinutes: 12,
    durationMinutes: 20,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['python'],
    languageTemplates: [
      {
        language: 'python',
        runtimeVersion: 'python3',
        entryPoint: 'main.py',
        files: [
          {
            name: 'main.py',
            isEntry: true,
            content: `import json
import sys


def second_largest(arr):
    arr.sort()
    return arr[-2]


if __name__ == "__main__":
    raw = sys.stdin.read().strip()
    values = json.loads(raw) if raw else []
    print(second_largest(values))
`,
          },
        ],
        referenceSolution: `import json
import sys


def second_largest(arr):
    unique = sorted(set(arr), reverse=True)
    if len(unique) < 2:
        return None
    return unique[1]


if __name__ == "__main__":
    raw = sys.stdin.read().strip()
    values = json.loads(raw) if raw else []
    print(second_largest(values))
`,
      },
    ],
    testCases: [
      tc('Normal array', 'public', 'normal', '[1, 2, 3]', '2'),
      tc('Unsorted array', 'public', 'normal', '[5, 1, 4]', '4'),
      tc('Duplicate maximum', 'hidden', 'edge', '[2, 2, 1]', '1'),
      tc('Single distinct value', 'hidden', 'edge', '[4, 4]', 'None'),
      tc('Empty array', 'hidden', 'edge', '[]', 'None'),
      tc('Negative values', 'hidden', 'boundary', '[-1, -2, -3]', '-2'),
      tc('Larger array', 'hidden', 'normal', '[10, 20, 30, 40]', '30'),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'logic', 'high', 'Sorting in place mutates the caller array.', 'Sort a copy or use a set instead of sorting the input directly.', 5, 7, 'main.py', 'arr.sort() reorders the original list, which is an unintended side effect.'),
        bug('bug-2', 'logic', 'high', 'Returns arr[-2], which is wrong when the maximum appears more than once.', 'Remove duplicates before selecting the second-largest value.', 7, 7, 'main.py', 'With [2, 2, 1], arr[-2] is 2, but the second-largest distinct value is 1.'),
        bug('bug-3', 'boundary', 'medium', 'No check for arrays with fewer than two distinct elements.', 'Return None when fewer than two unique values exist.', 5, 7, 'main.py', 'An empty or single-distinct array raises IndexError or returns a wrong value.'),
      ],
    },
    hints: [
      hint('Think about duplicate values: are two equal maximum values one value or two?'),
      hint('Consider what should happen when the array has only one distinct value or is empty.', 5, 1),
      hint('Do not change the caller array; build a sorted list of unique values.', 5, 2),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },

  // 2 ── Reverse String (JavaScript, Easy)
  {
    slug: 'reverse-string',
    title: 'Reverse String',
    shortDescription: 'Fix a JavaScript function that should reverse the characters of a string.',
    problemStatement:
      'reverseString(s) should return a new string with the characters of s in reverse order. The current implementation loops from left to right and appends characters, so it returns the input unchanged.',
    expectedBehavior: 'Read one line from standard input and print its characters in reverse order. An empty input produces an empty line.',
    inputFormat: 'One string (no surrounding quotes). The line may be empty.',
    outputFormat: 'The reversed string.',
    constraints: ['0 <= s.length <= 100000', 'Do not use the built-in Array.reverse on the original input string (convert first).'],
    instructions: ['Fix reverseString without changing the function signature or the I/O code.'],
    examples: [
      { input: 'hello', output: 'olleh' },
      { input: 'ab', output: 'ba' },
    ],
    difficulty: 'Easy',
    category: 'Strings',
    tags: ['strings', 'loops', 'two-pointers'],
    problemType: 'logical',
    estimatedMinutes: 10,
    durationMinutes: 15,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['javascript'],
    languageTemplates: [
      {
        language: 'javascript',
        runtimeVersion: 'node20',
        entryPoint: 'main.js',
        files: [
          {
            name: 'main.js',
            isEntry: true,
            content: `function reverseString(s) {
  let result = '';
  for (let i = 0; i < s.length; i++) {
    result += s[i];
  }
  return result;
}

const input = require('fs').readFileSync(0, 'utf8');
const line = input.replace(/\\r?\\n$/, '');
console.log(reverseString(line));
`,
          },
        ],
        referenceSolution: `function reverseString(s) {
  let result = '';
  for (let i = s.length - 1; i >= 0; i--) {
    result += s[i];
  }
  return result;
}

const input = require('fs').readFileSync(0, 'utf8');
const line = input.replace(/\\r?\\n$/, '');
console.log(reverseString(line));
`,
      },
    ],
    testCases: [
      tc('Basic word', 'public', 'normal', 'hello', 'olleh'),
      tc('Second word', 'public', 'normal', 'world', 'dlrow'),
      tc('Palindrome', 'hidden', 'normal', 'racecar', 'racecar'),
      tc('Single character', 'hidden', 'edge', 'a', 'a'),
      tc('Empty input', 'hidden', 'edge', '', ''),
      tc('Two characters', 'hidden', 'boundary', 'ab', 'ba'),
      tc('Mixed case', 'hidden', 'normal', 'AETHER', 'REHTEA'),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'logic', 'high', 'The loop runs forwards instead of backwards.', 'Iterate from s.length - 1 down to 0, or build the reversed string correctly.', 2, 6, 'main.js', 'Appending s[i] for i = 0..length-1 copies the string instead of reversing it.'),
      ],
    },
    hints: [
      hint('Where should the loop start and end to visit characters in reverse?', 5),
      hint('Check the behavior for a one-character string and an empty string.', 5, 1),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },

  // 3 ── Binary Search (C++, Medium)
  {
    slug: 'binary-search-cpp',
    title: 'Binary Search',
    shortDescription: 'Fix a C++ binary search that loops forever for missing targets.',
    problemStatement:
      'binarySearch(arr, target) receives a sorted array of distinct integers and a target value. It should return the 0-based index of target, or -1 if target is not present. The current loop updates lo = mid without shrinking the range, so searches for missing values may never terminate.',
    expectedBehavior:
      'Read line 1 as space-separated sorted integers and line 2 as the target. Print the 0-based index of the target, or -1 when it is not found. Return the first matching index.',
    inputFormat: 'Line 1: sorted integers separated by spaces. Line 2: a single integer target.',
    outputFormat: 'One integer: the index of target or -1.',
    constraints: ['1 <= arr.length <= 100000', 'Values fit in a 32-bit signed integer.', 'The function must run in O(log n).'],
    instructions: ['Fix the loop invariants in binarySearch. Keep main() unchanged.'],
    examples: [
      { input: '1 3 5 7 9\n5', output: '2' },
      { input: '1 3 5 7 9\n4', output: '-1' },
    ],
    difficulty: 'Medium',
    category: 'Searching',
    tags: ['binary-search', 'loops', 'off-by-one'],
    problemType: 'runtime',
    estimatedMinutes: 15,
    durationMinutes: 25,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['cpp'],
    languageTemplates: [
      {
        language: 'cpp',
        runtimeVersion: 'c++17',
        entryPoint: 'main.cpp',
        files: [
          {
            name: 'main.cpp',
            isEntry: true,
            content: `#include <iostream>
#include <vector>
#include <sstream>
#include <string>
using namespace std;

int binarySearch(const vector<int>& arr, int target) {
    int lo = 0;
    int hi = (int)arr.size() - 1;
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (arr[mid] == target) {
            lo = mid;
            break;
        }
        if (arr[mid] < target) {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }
    if (lo < (int)arr.size() && arr[lo] == target) return lo;
    return -1;
}

int main() {
    string line;
    if (!getline(cin, line)) return 0;
    vector<int> arr;
    stringstream ss(line);
    int x;
    while (ss >> x) arr.push_back(x);
    int target;
    if (!(cin >> target)) return 0;
    cout << binarySearch(arr, target) << endl;
    return 0;
}
`,
          },
        ],
        referenceSolution: `#include <iostream>
#include <vector>
#include <sstream>
#include <string>
using namespace std;

int binarySearch(const vector<int>& arr, int target) {
    int lo = 0;
    int hi = (int)arr.size() - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (arr[mid] == target) return mid;
        if (arr[mid] < target) lo = mid + 1;
        else hi = mid - 1;
    }
    return -1;
}
`,
      },
    ],
    testCases: [
      tc('Target present', 'public', 'normal', '1 3 5 7 9\n5', '2'),
      tc('Target is first', 'public', 'normal', '1 3 5 7 9\n1', '0'),
      tc('Target is last', 'hidden', 'normal', '1 3 5 7 9\n9', '4'),
      tc('Target missing', 'hidden', 'normal', '1 3 5 7 9\n4', '-1'),
      tc('Single element found', 'hidden', 'edge', '5\n5', '0'),
      tc('Single element missing', 'hidden', 'edge', '5\n3', '-1'),
      tc('Missing above range', 'hidden', 'boundary', '1 2 3 4 5 6\n10', '-1'),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'off_by_one', 'high', 'The loop condition lo < hi skips the final candidate.', 'Use while (lo <= hi) so the last remaining element is checked.', 10, 20, 'main.cpp', 'lo < hi stops before checking the range [lo, hi] when lo == hi.'),
        bug('bug-2', 'logic', 'critical', 'lo = mid does not shrink the range and can loop forever.', 'Advance lo to mid + 1 when arr[mid] < target.', 18, 20, 'main.cpp', 'When hi == lo + 1 and arr[mid] < target, lo stays mid and the loop repeats forever.'),
      ],
    },
    hints: [
      hint('Look at the loop condition: does it check the last remaining element?', 5),
      hint('When the middle value is too small, how should lo change to shrink the range?', 5, 1),
      hint('When the target is absent, the loop must terminate with an empty range.', 5, 2),
    ],
    evaluationConfig: evaluationConfig({ timeoutMs: 3000 }),
    isPublished: true,
  },

  // 4 ── Linked List Cycle Detection (Java, Medium)
  {
    slug: 'linked-list-cycle-detection',
    title: 'Linked List Cycle Detection',
    shortDescription: 'Fix a Java cycle detector that crashes on empty lists and misreports single nodes.',
    problemStatement:
      'hasCycle(head) should return true when a singly linked list contains a cycle and false otherwise. Input describes the list values and the index where the tail connects back (-1 for no cycle). The current implementation throws a NullPointerException on an empty list and returns true for a single node with no cycle.',
    expectedBehavior:
      'Read line 1 as space-separated node values (may be empty) and line 2 as the position where the tail connects (-1 means no cycle). Print true if a cycle exists, otherwise false.',
    inputFormat: 'Line 1: node values separated by spaces (may be empty). Line 2: connect position (-1 or 0-based index).',
    outputFormat: 'true or false.',
    constraints: ['0 <= number of nodes <= 100000', 'Use O(1) extra space (Floyd cycle detection).'],
    instructions: ['Fix hasCycle so empty lists and single-node lists never crash and return the correct answer.', 'Do not change main().'],
    examples: [
      { input: '1 2 3\n-1', output: 'false' },
      { input: '1 2 3\n1', output: 'true' },
    ],
    difficulty: 'Medium',
    category: 'Data Structures',
    tags: ['linked-list', 'two-pointers', 'null-safety'],
    problemType: 'runtime',
    estimatedMinutes: 18,
    durationMinutes: 25,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['java'],
    languageTemplates: [
      {
        language: 'java',
        runtimeVersion: 'java17',
        entryPoint: 'Main.java',
        files: [
          {
            name: 'Main.java',
            isEntry: true,
            content: `import java.io.*;
import java.util.*;

public class Main {
    static class ListNode {
        int val;
        ListNode next;
        ListNode(int val) { this.val = val; }
    }

    static boolean hasCycle(ListNode head) {
        ListNode slow = head;
        ListNode fast = head;
        while (fast.next != null && fast.next.next != null) {
            slow = slow.next;
            fast = fast.next.next;
            if (slow == fast) return true;
        }
        return fast == slow;
    }

    public static void main(String[] args) throws Exception {
        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
        String line = br.readLine();
        String posLine = br.readLine();
        int pos = -1;
        if (posLine != null && !posLine.trim().isEmpty()) pos = Integer.parseInt(posLine.trim());
        ListNode head = null;
        ListNode tail = null;
        if (line != null && !line.trim().isEmpty()) {
            String[] parts = line.trim().split("\\\\s+");
            for (String p : parts) {
                ListNode node = new ListNode(Integer.parseInt(p));
                if (head == null) { head = node; tail = node; }
                else { tail.next = node; tail = node; }
            }
        }
        if (head != null && pos >= 0) {
            ListNode cycleNode = head;
            for (int i = 0; i < pos; i++) cycleNode = cycleNode.next;
            tail.next = cycleNode;
        }
        System.out.println(hasCycle(head));
    }
}
`,
          },
        ],
        referenceSolution: `    static boolean hasCycle(ListNode head) {
        if (head == null || head.next == null) return false;
        ListNode slow = head;
        ListNode fast = head;
        while (fast != null && fast.next != null) {
            slow = slow.next;
            fast = fast.next.next;
            if (slow == fast) return true;
        }
        return false;
    }
`,
      },
    ],
    testCases: [
      tc('No cycle', 'public', 'normal', '1 2 3\n-1', 'false'),
      tc('Cycle in the middle', 'public', 'normal', '1 2 3\n1', 'true'),
      tc('Single node no cycle', 'hidden', 'edge', '1\n-1', 'false'),
      tc('Empty list', 'hidden', 'edge', '\n-1', 'false'),
      tc('Two-node cycle', 'hidden', 'boundary', '1 2\n0', 'true'),
      tc('Two nodes no cycle', 'hidden', 'boundary', '1 2\n-1', 'false'),
      tc('Single node self cycle', 'hidden', 'edge', '1\n0', 'true'),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'null_reference', 'high', 'The while condition dereferences fast without checking whether fast is null.', 'Return false for an empty list (and when fast or fast.next is null).', 12, 16, 'Main.java', 'When head is null, fast.next throws a NullPointerException.'),
        bug('bug-2', 'logic', 'high', 'return fast == slow returns true for a single node without a cycle.', 'Return false when the loop finishes without the pointers meeting.', 19, 19, 'Main.java', 'For a single node, slow and fast are both head because the loop never runs, so fast == slow is true.'),
      ],
    },
    hints: [
      hint('What happens when head is null? Check every dereference.', 5),
      hint('For one node with no cycle, what do slow and fast point to after the loop?', 5, 1),
      hint('Cycle detection usually returns false after the loop finishes naturally.', 5, 2),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },

  // 5 ── LRU Cache (Python, Hard)
  {
    slug: 'lru-cache',
    title: 'LRU Cache',
    shortDescription: 'Fix an LRU cache that evicts by insertion order instead of least-recently-used order.',
    problemStatement:
      'Implement LRUCache(capacity) with get(key) and put(key, value). get returns the value or -1 when the key is missing. put inserts or updates the key; when the cache exceeds capacity, it must evict the least recently used key. Both get and put mark the key as most recently used. The current code never refreshes a key on get, so it evicts the wrong entry.',
    expectedBehavior:
      'Read a JSON object {"capacity": number, "ops": [["put", key, value] | ["get", key], ...]}. Print a JSON array with the result of every operation: null for put, the value or -1 for get.',
    inputFormat: 'JSON object with capacity and ops array.',
    outputFormat: 'JSON array of results.',
    constraints: ['1 <= capacity <= 3000', '1 <= ops.length <= 20000', 'get and put must run in O(1) average time.'],
    instructions: ['Fix the cache so get refreshes recency and eviction removes the least recently used key.'],
    examples: [
      {
        input: '{"capacity": 2, "ops": [["put", 1, 1], ["put", 2, 2], ["get", 1], ["put", 3, 3], ["get", 2]]}',
        output: '[null, null, 1, null, -1]',
      },
    ],
    difficulty: 'Hard',
    category: 'Data Structures',
    tags: ['lru-cache', 'hashing', 'data-structures', 'oops'],
    problemType: 'logical',
    estimatedMinutes: 25,
    durationMinutes: 40,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['python'],
    languageTemplates: [
      {
        language: 'python',
        runtimeVersion: 'python3',
        entryPoint: 'main.py',
        files: [
          {
            name: 'main.py',
            isEntry: true,
            content: `import json
import sys


class LRUCache:
    def __init__(self, capacity):
        self.capacity = capacity
        self.store = {}

    def get(self, key):
        return self.store.get(key, -1)

    def put(self, key, value):
        if key not in self.store and len(self.store) >= self.capacity:
            self.store.pop(next(iter(self.store)))
        self.store[key] = value


if __name__ == "__main__":
    data = json.loads(sys.stdin.read())
    cache = LRUCache(data["capacity"])
    out = []
    for op in data["ops"]:
        if op[0] == "put":
            cache.put(op[1], op[2])
            out.append(None)
        else:
            out.append(cache.get(op[1]))
    print(json.dumps(out))
`,
          },
        ],
        referenceSolution: `class LRUCache:
    def __init__(self, capacity):
        self.capacity = capacity
        self.store = {}

    def get(self, key):
        if key not in self.store:
            return -1
        value = self.store.pop(key)
        self.store[key] = value
        return value

    def put(self, key, value):
        if key in self.store:
            self.store.pop(key)
        elif len(self.store) >= self.capacity:
            self.store.pop(next(iter(self.store)))
        self.store[key] = value
`,
      },
    ],
    testCases: [
      tc(
        'Standard LRU sequence',
        'public',
        'normal',
        '{"capacity": 2, "ops": [["put", 1, 1], ["put", 2, 2], ["get", 1], ["put", 3, 3], ["get", 2]]}',
        '[null, null, 1, null, -1]',
      ),
      tc(
        'Update existing key',
        'public',
        'normal',
        '{"capacity": 2, "ops": [["put", 1, 10], ["put", 2, 20], ["put", 1, 30], ["get", 1], ["put", 3, 40], ["get", 2], ["get", 3]]}',
        '[null, null, null, 30, null, -1, 40]',
      ),
      tc(
        'Capacity one',
        'hidden',
        'edge',
        '{"capacity": 1, "ops": [["put", 1, 1], ["get", 1], ["put", 2, 2], ["get", 1], ["get", 2]]}',
        '[null, 1, null, -1, 2]',
      ),
      tc(
        'Missing key on empty cache',
        'hidden',
        'edge',
        '{"capacity": 3, "ops": [["get", 9]]}',
        '[-1]',
      ),
      tc(
        'Repeated gets refresh recency',
        'hidden',
        'boundary',
        '{"capacity": 3, "ops": [["put", 1, 1], ["put", 2, 2], ["put", 3, 3], ["get", 1], ["get", 2], ["put", 4, 4], ["get", 3], ["get", 1], ["get", 2], ["get", 4]]}',
        '[null, null, null, 1, 2, null, -1, 1, 2, 4]',
      ),
      tc(
        'Full eviction trace',
        'hidden',
        'normal',
        '{"capacity": 2, "ops": [["put", 1, 1], ["put", 2, 2], ["get", 1], ["put", 3, 3], ["get", 2], ["put", 4, 4], ["get", 1], ["get", 3], ["get", 4]]}',
        '[null, null, 1, null, -1, null, -1, 3, 4]',
      ),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'logic', 'high', 'get does not mark the accessed key as most recently used.', 'Move the accessed key to the most-recent position when get succeeds.', 12, 13, 'main.py', 'Because get does not reorder the dict, keys stay in insertion order and the wrong entry is evicted.'),
        bug('bug-2', 'logic', 'medium', 'Updating an existing key also does not refresh its recency.', 'Remove and re-insert the key on every put so it becomes most recently used.', 15, 18, 'main.py', 'Setting store[key] on an existing key keeps its old position in the dict.'),
      ],
    },
    hints: [
      hint('What order does a Python dict iterate keys in? Does get change that order?', 5),
      hint('To refresh recency, remove the key and re-insert it at the end.', 5, 1),
      hint('Updating an existing key must also count as a recent use.', 5, 2),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },

  // 6 ── SQL Query Debugging (SQL, Medium)
  {
    slug: 'sql-department-average-salary',
    title: 'SQL Query Debugging',
    shortDescription: 'Fix a SQL query that filters and sorts department salary averages incorrectly.',
    problemStatement:
      'Write a query over the employees table that returns each department with at least 3 employees, together with its average salary rounded to 2 decimal places. Exclude departments with fewer than 3 employees. Sort the result by average salary from highest to lowest. The current query uses the wrong HAVING threshold and sorts ascending.',
    expectedBehavior:
      'The test input creates the SQLite schema and rows. Execute one SELECT statement that returns rows of (department, avg_salary) for departments with at least 3 employees, ordered by avg_salary descending.',
    inputFormat: 'A SQL setup script that creates the employees table and inserts rows.',
    outputFormat: 'A single SELECT query returning (department, avg_salary) ordered by avg_salary descending.',
    constraints: ['employees(id INTEGER, name TEXT, department TEXT, salary REAL)', 'Use AVG(salary) rounded with ROUND(..., 2)', 'Exclude departments with fewer than 3 employees.'],
    instructions: ['Fix the query in query.sql. The database is created fresh for every test.', 'Write one statement; trailing semicolons are allowed.'],
    examples: [
      {
        input: '3 employees in Eng with average 110000, 3 in HR with average 72000',
        output: '[["Eng", 110000.0], ["HR", 72000.0]]',
      },
    ],
    difficulty: 'Medium',
    category: 'Database',
    tags: ['sql', 'group-by', 'having', 'order-by'],
    problemType: 'logical',
    estimatedMinutes: 12,
    durationMinutes: 20,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['sql'],
    languageTemplates: [
      {
        language: 'sql',
        runtimeVersion: 'sqlite3',
        entryPoint: 'query.sql',
        files: [
          {
            name: 'query.sql',
            isEntry: true,
            content: `SELECT department, ROUND(AVG(salary), 2) AS avg_salary
FROM employees
GROUP BY department
HAVING COUNT(*) >= 2
ORDER BY avg_salary ASC;
`,
          },
        ],
        referenceSolution: `SELECT department, ROUND(AVG(salary), 2) AS avg_salary
FROM employees
GROUP BY department
HAVING COUNT(*) >= 3
ORDER BY avg_salary DESC;
`,
      },
    ],
    testCases: [
      tc(
        'Two qualifying departments',
        'public',
        'normal',
        `CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, department TEXT, salary REAL);
INSERT INTO employees VALUES
  (1, 'A', 'Eng', 100000), (2, 'B', 'Eng', 120000), (3, 'C', 'Eng', 110000),
  (4, 'D', 'Sales', 80000), (5, 'E', 'Sales', 90000),
  (6, 'F', 'HR', 70000), (7, 'G', 'HR', 72000), (8, 'H', 'HR', 74000);`,
        '[["Eng", 110000.0], ["HR", 72000.0]]',
      ),
      tc(
        'Three qualifying departments',
        'public',
        'normal',
        `CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, department TEXT, salary REAL);
INSERT INTO employees VALUES
  (1, 'A', 'Ops', 50000), (2, 'B', 'Ops', 60000), (3, 'C', 'Ops', 70000),
  (4, 'D', 'QA', 40000), (5, 'E', 'QA', 50000), (6, 'F', 'QA', 60000), (7, 'G', 'QA', 55000),
  (8, 'H', 'Finance', 45000), (9, 'I', 'Finance', 55000), (10, 'J', 'Finance', 65000);`,
        '[["Ops", 60000.0], ["Finance", 55000.0], ["QA", 51250.0]]',
      ),
      tc(
        'Empty table',
        'hidden',
        'edge',
        'CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, department TEXT, salary REAL);',
        '[]',
      ),
      tc(
        'No department has three employees',
        'hidden',
        'edge',
        `CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, department TEXT, salary REAL);
INSERT INTO employees VALUES (1, 'A', 'Eng', 100), (2, 'B', 'Eng', 200), (3, 'C', 'HR', 300), (4, 'D', 'HR', 400);`,
        '[]',
      ),
      tc(
        'Exactly three employees with fractional average',
        'hidden',
        'boundary',
        `CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, department TEXT, salary REAL);
INSERT INTO employees VALUES (1, 'A', 'Eng', 100), (2, 'B', 'Eng', 100), (3, 'C', 'Eng', 101);`,
        '[["Eng", 100.33]]',
      ),
      tc(
        'Boundary threshold with mixed departments',
        'hidden',
        'boundary',
        `CREATE TABLE employees (id INTEGER PRIMARY KEY, name TEXT, department TEXT, salary REAL);
INSERT INTO employees VALUES
  (1, 'A', 'Eng', 90000), (2, 'B', 'Eng', 90000), (3, 'C', 'Eng', 90000), (4, 'D', 'Eng', 90000),
  (5, 'E', 'HR', 50000), (6, 'F', 'HR', 70000), (7, 'G', 'HR', 60000),
  (8, 'H', 'Legal', 100000), (9, 'I', 'Legal', 100000);`,
        '[["Eng", 90000.0], ["HR", 60000.0]]',
      ),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'database_query', 'high', 'HAVING COUNT(*) >= 2 includes departments with only two employees.', 'Change the threshold to >= 3.', 4, 4, 'query.sql', 'The requirement is at least 3 employees per department.'),
        bug('bug-2', 'database_query', 'medium', 'ORDER BY avg_salary ASC sorts lowest average first.', 'Order by avg_salary DESC.', 5, 5, 'query.sql', 'The result must be ordered from highest average salary to lowest.'),
      ],
    },
    hints: [
      hint('Read the requirement again: how many employees must a department have?', 5),
      hint('Which sort direction puts the highest average first?', 5, 1),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },

  // 7 ── REST API Validation Bug (TypeScript, Medium)
  {
    slug: 'rest-api-validation',
    title: 'REST API Validation Bug',
    shortDescription: 'Fix a TypeScript request validator with a wrong status code and an age-boundary bug.',
    problemStatement:
      'validateUser(input) validates a request body for creating a user. A valid body has a name of at least 2 characters, a valid email containing "@", and a numeric age of 18 or more. It returns { status, errors }: 201 when valid, and 400 with a list of invalid field names otherwise. The current code returns 200 on validation errors and rejects exactly 18.',
    expectedBehavior:
      'Read a JSON object from standard input and print the JSON result of validateUser. The errors array lists invalid fields in the order name, email, age.',
    inputFormat: 'JSON object, for example {"name": "Asha", "email": "asha@example.com", "age": 22}.',
    outputFormat: 'JSON object {"status": number, "errors": string[]}.',
    constraints: ['name must be a string with trimmed length >= 2', 'email must be a string containing "@"', 'age must be a number >= 18'],
    instructions: ['Fix the boundary check and the response status in validateUser.', 'Keep the function signature and key order (status, errors).'],
    examples: [
      { input: '{"name": "Asha", "email": "asha@example.com", "age": 22}', output: '{"status": 201, "errors": []}' },
      { input: '{"name": "A", "email": "bad", "age": 15}', output: '{"status": 400, "errors": ["name", "email", "age"]}' },
    ],
    difficulty: 'Medium',
    category: 'API and Backend',
    tags: ['typescript', 'validation', 'rest-api', 'status-codes'],
    problemType: 'logical',
    estimatedMinutes: 15,
    durationMinutes: 20,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['typescript'],
    languageTemplates: [
      {
        language: 'typescript',
        runtimeVersion: 'typescript5',
        entryPoint: 'main.ts',
        files: [
          {
            name: 'main.ts',
            isEntry: true,
            content: `declare function require(name: string): any;

interface UserInput {
  name?: unknown;
  email?: unknown;
  age?: unknown;
}

export function validateUser(input: UserInput): { status: number; errors: string[] } {
  const errors: string[] = [];
  if (typeof input.name !== 'string' || input.name.trim().length < 2) {
    errors.push('name');
  }
  if (typeof input.email !== 'string' || !input.email.includes('@')) {
    errors.push('email');
  }
  if (typeof input.age !== 'number' || input.age <= 18) {
    errors.push('age');
  }
  return { status: errors.length > 0 ? 200 : 201, errors };
}

const fs = require('fs');
const raw = fs.readFileSync(0, 'utf8');
const parsed = raw.trim() ? JSON.parse(raw) : {};
console.log(JSON.stringify(validateUser(parsed)));
`,
          },
        ],
        referenceSolution: `export function validateUser(input: UserInput): { status: number; errors: string[] } {
  const errors: string[] = [];
  if (typeof input.name !== 'string' || input.name.trim().length < 2) {
    errors.push('name');
  }
  if (typeof input.email !== 'string' || !input.email.includes('@')) {
    errors.push('email');
  }
  if (typeof input.age !== 'number' || input.age < 18) {
    errors.push('age');
  }
  return { status: errors.length > 0 ? 400 : 201, errors };
}
`,
      },
    ],
    testCases: [
      tc(
        'Valid user',
        'public',
        'normal',
        '{"name": "Asha", "email": "asha@example.com", "age": 22}',
        '{"status": 201, "errors": []}',
      ),
      tc(
        'All fields invalid',
        'public',
        'normal',
        '{"name": "A", "email": "not-an-email", "age": 15}',
        '{"status": 400, "errors": ["name", "email", "age"]}',
      ),
      tc(
        'Age exactly 18 is valid',
        'hidden',
        'edge',
        '{"name": "Ravi", "email": "ravi@example.com", "age": 18}',
        '{"status": 201, "errors": []}',
      ),
      tc(
        'Age as a string is invalid',
        'hidden',
        'edge',
        '{"name": "Ravi", "email": "ravi@example.com", "age": "20"}',
        '{"status": 400, "errors": ["age"]}',
      ),
      tc(
        'Name exactly two characters is valid',
        'hidden',
        'boundary',
        '{"name": "Jo", "email": "jo@example.com", "age": 30}',
        '{"status": 201, "errors": []}',
      ),
      tc(
        'Only the email is invalid',
        'hidden',
        'normal',
        '{"name": "Meera", "email": "meera.example.com", "age": 25}',
        '{"status": 400, "errors": ["email"]}',
      ),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'validation', 'high', 'Returns status 200 for invalid input instead of 400.', 'Return 400 when the errors array is not empty.', 21, 21, 'main.ts', 'A validation failure must return 400 Bad Request, not 200 OK.'),
        bug('bug-2', 'boundary', 'medium', 'The check age <= 18 rejects a valid age of 18.', 'Use age < 18 so exactly 18 is accepted.', 18, 20, 'main.ts', 'The requirement is age >= 18, so 18 must pass.'),
      ],
    },
    hints: [
      hint('Which HTTP status code means the request body failed validation?', 5),
      hint('Check the age condition at the boundary value 18.', 5, 1),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },

  // 8 ── Async JavaScript Error Handling (JavaScript, Hard)
  {
    slug: 'async-javascript-error-handling',
    title: 'Async JavaScript Error Handling',
    shortDescription: 'Fix an async loader that silently drops rejected requests instead of reporting failures.',
    problemStatement:
      'loadAll(ids, failIds) loads each id concurrently. An id in failIds fails, every other id succeeds. The function must return { ok, failed } where ok lists the ids that loaded and failed lists the ids that failed, each sorted ascending. The current implementation catches errors but never records them, so failed always stays empty.',
    expectedBehavior:
      'Read a JSON object {"ids": number[], "failIds": number[]} and print the JSON result of loadAll with sorted ok and failed arrays.',
    inputFormat: 'JSON object with ids and failIds arrays.',
    outputFormat: 'JSON object {"ok": number[], "failed": number[]} with both arrays sorted ascending.',
    constraints: ['0 <= ids.length <= 1000', 'Every id in failIds must appear in failed exactly once.', 'Both arrays must be sorted ascending.'],
    instructions: ['Keep concurrent loading, but record each failure in failed.', 'Do not reject the whole call when one id fails.'],
    examples: [
      { input: '{"ids": [1, 2, 3], "failIds": [2]}', output: '{"ok": [1, 3], "failed": [2]}' },
    ],
    difficulty: 'Hard',
    category: 'Language-specific debugging',
    tags: ['javascript', 'async', 'promises', 'error-handling'],
    problemType: 'api_backend',
    estimatedMinutes: 20,
    durationMinutes: 30,
    maxMarks: 100,
    maxAttempts: 5,
    supportedLanguages: ['javascript'],
    languageTemplates: [
      {
        language: 'javascript',
        runtimeVersion: 'node20',
        entryPoint: 'main.js',
        files: [
          {
            name: 'main.js',
            isEntry: true,
            content: `async function loadAll(ids, failIds) {
  const ok = [];
  await Promise.all(ids.map(async (id) => {
    try {
      if (failIds.includes(id)) {
        throw new Error('fetch failed for ' + id);
      }
      ok.push(id);
    } catch (err) {
      // Error swallowed: failed ids are never recorded.
    }
  }));
  return { ok: ok.sort((a, b) => a - b), failed: [] };
}

const fs = require('fs');
const raw = fs.readFileSync(0, 'utf8');
const input = raw.trim() ? JSON.parse(raw) : { ids: [], failIds: [] };

loadAll(input.ids || [], input.failIds || [])
  .then((result) => console.log(JSON.stringify(result)))
  .catch(() => console.log(JSON.stringify({ ok: [], failed: [] })));
`,
          },
        ],
        referenceSolution: `async function loadAll(ids, failIds) {
  const ok = [];
  const failed = [];
  await Promise.all(ids.map(async (id) => {
    try {
      if (failIds.includes(id)) {
        throw new Error('fetch failed for ' + id);
      }
      ok.push(id);
    } catch (err) {
      failed.push(id);
    }
  }));
  return { ok: ok.sort((a, b) => a - b), failed: failed.sort((a, b) => a - b) };
}
`,
      },
    ],
    testCases: [
      tc('One failed id', 'public', 'normal', '{"ids": [1, 2, 3], "failIds": [2]}', '{"ok": [1, 3], "failed": [2]}'),
      tc('No failures', 'public', 'normal', '{"ids": [5, 6], "failIds": []}', '{"ok": [5, 6], "failed": []}'),
      tc('Empty input list', 'hidden', 'edge', '{"ids": [], "failIds": []}', '{"ok": [], "failed": []}'),
      tc('All requests fail', 'hidden', 'edge', '{"ids": [1, 2], "failIds": [1, 2]}', '{"ok": [], "failed": [1, 2]}'),
      tc('Unsorted input ids', 'hidden', 'normal', '{"ids": [30, 10, 20], "failIds": [10]}', '{"ok": [20, 30], "failed": [10]}'),
      tc('Multiple failures preserve sort order', 'hidden', 'boundary', '{"ids": [4, 2, 9, 7], "failIds": [9, 2]}', '{"ok": [4, 7], "failed": [2, 9]}'),
    ],
    bugConfig: {
      showCount: true,
      bugs: [
        bug('bug-1', 'error_handling', 'high', 'The catch block swallows the error without recording the failed id.', 'Push the failed id into a failed array inside the catch block.', 11, 13, 'main.js', 'Because failures are discarded, the caller cannot tell which ids did not load.'),
        bug('bug-2', 'logic', 'medium', 'The returned failed array is always the literal empty array.', 'Return the collected failed ids sorted ascending.', 15, 15, 'main.js', 'The result never reports partial failures.'),
      ],
    },
    hints: [
      hint('Look at the catch block: what happens to an id that fails?', 5),
      hint('The result must report both loaded and failed ids, and both arrays must be sorted.', 5, 1),
    ],
    evaluationConfig: evaluationConfig(),
    isPublished: true,
  },
];
