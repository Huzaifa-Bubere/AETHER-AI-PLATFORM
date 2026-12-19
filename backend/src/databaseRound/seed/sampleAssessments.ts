/**
 * Admin-managed sample Database Round assessments.
 * All data is plain configuration. Nothing here is hardcoded in the frontend.
 */

const col = (name: string, type: string, extra: any = {}) => ({ name, type, ...extra });
const fk = (table: string, column = 'id') => ({ table, column });
const pk = (name: string, type = 'INTEGER') => col(name, type, { primaryKey: true, notNull: true });
const table = (name: string, columns: any[], indexes: any[] = [], constraints: string[] = []) => ({ name, columns, indexes, constraints });
const test = (id: string, name: string, args: any = {}) => ({ id, name, ...args });
const hint = (id: string, text: string, penalty = 0) => ({ id, text, penalty });

const base = (title: string, category: string, difficulty: string, description: string, problemStatement: string, extra: any = {}) => ({
  title,
  category,
  difficulty,
  description,
  problemStatement,
  databaseEngine: 'sqlite',
  sqlDialect: 'sqlite',
  status: 'DRAFT',
  ...extra,
});

export const SAMPLE_DB_ASSESSMENTS: any[] = [
  // ---------------- SQL QUERY WRITING ----------------
  {
    ...base(
      'Employee Salary Analysis',
      'SQL Query Writing',
      'Beginner',
      'Find employees whose salary is above their department average.',
      "Find all employees whose salary is greater than their department's average salary. Return each employee's name, department, and salary. Sort by salary descending, then name ascending.",
      {
        businessScenario: 'The HR team wants a fair-pay review list of employees who earn above their department average.',
        instructions: ['Use the employees table.', 'Return exactly three columns: name, department, salary.', 'Do not include employees whose salary equals the department average.'],
        inputRequirements: ['Table employees(id, name, department, salary, hire_date)'],
        expectedOutputColumns: ['name', 'department', 'salary'],
        constraints: ['Use standard SQL supported by SQLite.', 'Sort by salary DESC, then name ASC.'],
        starterQuery: '-- Write a query to find employees above their department average\nSELECT ',
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 25,
        maxAttempts: 5,
        hints: [hint('hint-1', 'A correlated subquery or window function can compute the department average.'), hint('hint-2', 'Compare each employee salary with AVG(salary) for the same department.', 5)],
        exampleQueries: [{ title: 'Department average', sql: 'SELECT department, AVG(salary) AS avg_salary FROM employees GROUP BY department;' }],
        schema: { name: 'company', tables: [table('employees', [pk('id'), col('name', 'TEXT', { notNull: true }), col('department', 'TEXT', { notNull: true }), col('salary', 'REAL', { notNull: true }), col('hire_date', 'TEXT')])] },
        initialDataset: { tables: { employees: [
          { id: 1, name: 'Alice', department: 'Engineering', salary: 120000, hire_date: '2021-03-15' },
          { id: 2, name: 'Bob', department: 'Engineering', salary: 100000, hire_date: '2022-07-01' },
          { id: 3, name: 'Carol', department: 'Sales', salary: 90000, hire_date: '2020-01-20' },
          { id: 4, name: 'Dave', department: 'Sales', salary: 70000, hire_date: '2023-05-10' },
          { id: 5, name: 'Eve', department: 'HR', salary: 80000, hire_date: '2019-11-05' },
          { id: 6, name: 'Frank', department: 'HR', salary: 60000, hire_date: '2024-02-01' },
        ] } },
        testConfig: {
          publicTests: [test('emp-pub-1', 'Public sample', { visibility: 'public', marks: 1, expected: { columns: ['name', 'department', 'salary'], rows: [['Alice', 'Engineering', 120000], ['Carol', 'Sales', 90000], ['Eve', 'HR', 80000]] } })],
          hiddenTests: [
            test('emp-hid-1', 'Tied top salaries', { marks: 2, dataset: { tables: { employees: [
              { id: 1, name: 'A', department: 'Eng', salary: 100, hire_date: '2020-01-01' }, { id: 2, name: 'B', department: 'Eng', salary: 100, hire_date: '2020-01-01' },
              { id: 3, name: 'C', department: 'Eng', salary: 80, hire_date: '2020-01-01' }, { id: 4, name: 'D', department: 'Sales', salary: 50, hire_date: '2020-01-01' },
              { id: 5, name: 'E', department: 'Sales', salary: 60, hire_date: '2020-01-01' },
            ] } }, expectedSql: 'SELECT name, department, salary FROM employees e WHERE salary > (SELECT AVG(salary) FROM employees e2 WHERE e2.department = e.department) ORDER BY salary DESC, name ASC' }),
            test('emp-hid-2', 'All equal salaries edge case', { marks: 1, edgeCase: true, dataset: { tables: { employees: [
              { id: 1, name: 'A', department: 'Eng', salary: 80, hire_date: '2020-01-01' }, { id: 2, name: 'B', department: 'Eng', salary: 80, hire_date: '2020-01-01' },
            ] } }, expectedSql: 'SELECT name, department, salary FROM employees e WHERE salary > (SELECT AVG(salary) FROM employees e2 WHERE e2.department = e.department) ORDER BY salary DESC, name ASC' }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Customer Order Summary',
      'Aggregation and Grouping',
      'Beginner',
      'Summarize completed orders for each customer.',
      "For each customer with at least one completed order, return the customer name, number of completed orders, and total amount spent on completed orders. Exclude cancelled and pending orders. Sort by total spent descending, then customer name ascending.",
      {
        businessScenario: 'The sales team wants a repeat-customer summary based only on completed orders.',
        instructions: ['Use customers and orders.', 'Count only orders where status = completed.', 'Return columns customer_name, total_orders, total_spent.'],
        expectedOutputColumns: ['customer_name', 'total_orders', 'total_spent'],
        starterQuery: '-- Summarize completed orders per customer\nSELECT ',
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 25,
        hints: [hint('hint-1', 'Join customers with orders, then group by the customer.'), hint('hint-2', 'Filter completed orders before aggregation.', 5)],
        schema: { name: 'shop', tables: [
          table('customers', [pk('id'), col('name', 'TEXT', { notNull: true }), col('email', 'TEXT', { unique: true }), col('city', 'TEXT')]),
          table('orders', [pk('id'), col('customer_id', 'INTEGER', { notNull: true, references: fk('customers') }), col('total_amount', 'REAL', { notNull: true }), col('status', 'TEXT', { notNull: true }), col('created_at', 'TEXT')]),
        ] },
        initialDataset: { tables: {
          customers: [{ id: 1, name: 'Alice', email: 'alice@example.com', city: 'Pune' }, { id: 2, name: 'Bob', email: 'bob@example.com', city: 'Mumbai' }, { id: 3, name: 'Carol', email: 'carol@example.com', city: 'Delhi' }],
          orders: [
            { id: 1, customer_id: 1, total_amount: 100, status: 'completed', created_at: '2026-01-10' }, { id: 2, customer_id: 1, total_amount: 50, status: 'completed', created_at: '2026-02-11' },
            { id: 3, customer_id: 2, total_amount: 200, status: 'completed', created_at: '2026-01-05' }, { id: 4, customer_id: 2, total_amount: 75, status: 'cancelled', created_at: '2026-02-01' },
            { id: 5, customer_id: 3, total_amount: 80, status: 'completed', created_at: '2026-03-01' },
          ],
        } },
        testConfig: {
          publicTests: [test('cust-pub-1', 'Public sample', { visibility: 'public', expected: { columns: ['customer_name', 'total_orders', 'total_spent'], rows: [['Bob', 1, 200], ['Alice', 2, 150], ['Carol', 1, 80]] } })],
          hiddenTests: [
            test('cust-hid-1', 'Cancelled-only customers are excluded', { marks: 2, dataset: { tables: {
              customers: [{ id: 1, name: 'A', email: 'a@x.com', city: 'X' }, { id: 2, name: 'B', email: 'b@x.com', city: 'Y' }, { id: 3, name: 'C', email: 'c@x.com', city: 'Z' }],
              orders: [{ id: 1, customer_id: 1, total_amount: 40, status: 'completed', created_at: '2026-01-01' }, { id: 2, customer_id: 1, total_amount: 60, status: 'completed', created_at: '2026-01-02' }, { id: 3, customer_id: 2, total_amount: 500, status: 'cancelled', created_at: '2026-01-03' }, { id: 4, customer_id: 3, total_amount: 100, status: 'completed', created_at: '2026-01-04' }],
            } }, expectedSql: "SELECT c.name AS customer_name, COUNT(o.id) AS total_orders, SUM(o.total_amount) AS total_spent FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.status = 'completed' GROUP BY c.id, c.name ORDER BY total_spent DESC, customer_name ASC" }),
            test('cust-hid-2', 'Tied totals break by name', { marks: 1, edgeCase: true, dataset: { tables: {
              customers: [{ id: 1, name: 'Zara', email: 'z@x.com', city: 'X' }, { id: 2, name: 'Amy', email: 'a@x.com', city: 'Y' }],
              orders: [{ id: 1, customer_id: 1, total_amount: 100, status: 'completed', created_at: '2026-01-01' }, { id: 2, customer_id: 2, total_amount: 100, status: 'completed', created_at: '2026-01-01' }],
            } }, expectedSql: "SELECT c.name AS customer_name, COUNT(o.id) AS total_orders, SUM(o.total_amount) AS total_spent FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.status = 'completed' GROUP BY c.id, c.name ORDER BY total_spent DESC, customer_name ASC" }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Department-wise Highest Salary',
      'Joins and Relationships',
      'Intermediate',
      'Return the highest-paid employee in each department.',
      "For every department that has at least one employee, return the department name, the name of its highest-paid employee, and that employee's salary. If there is a tie, choose the employee with the lowest id. Sort by department name ascending.",
      {
        businessScenario: 'Leadership wants one top earner per department for a recognition program.',
        instructions: ['Use departments and employees.', 'Exclude departments with no employees.', 'One row per department. Tie-break by lowest employee id.'],
        expectedOutputColumns: ['department_name', 'employee_name', 'salary'],
        starterQuery: '-- Return one highest-paid employee per department\nSELECT ',
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 40,
        difficulty: 'Intermediate',
        hints: [hint('hint-1', 'A window function ROW_NUMBER() can rank salaries within each department.'), hint('hint-2', 'Partition by department_id and order by salary DESC, id ASC.', 5)],
        schema: { name: 'company', tables: [
          table('departments', [pk('id'), col('name', 'TEXT', { notNull: true, unique: true })]),
          table('employees', [pk('id'), col('name', 'TEXT', { notNull: true }), col('department_id', 'INTEGER', { notNull: true, references: fk('departments') }), col('salary', 'REAL', { notNull: true })]),
        ] },
        initialDataset: { tables: {
          departments: [{ id: 1, name: 'Engineering' }, { id: 2, name: 'Sales' }, { id: 3, name: 'HR' }, { id: 4, name: 'Legal' }],
          employees: [{ id: 1, name: 'Alice', department_id: 1, salary: 120000 }, { id: 2, name: 'Bob', department_id: 1, salary: 100000 }, { id: 3, name: 'Carol', department_id: 2, salary: 90000 }, { id: 4, name: 'Dave', department_id: 2, salary: 90000 }, { id: 5, name: 'Eve', department_id: 3, salary: 80000 }],
        } },
        testConfig: {
          publicTests: [test('dept-pub-1', 'Public sample', { visibility: 'public', expected: { columns: ['department_name', 'employee_name', 'salary'], rows: [['Engineering', 'Alice', 120000], ['HR', 'Eve', 80000], ['Sales', 'Carol', 90000]] } })],
          hiddenTests: [
            test('dept-hid-1', 'Tie-break and empty department', { marks: 2, dataset: { tables: {
              departments: [{ id: 1, name: 'Alpha' }, { id: 2, name: 'Beta' }, { id: 3, name: 'Gamma' }],
              employees: [{ id: 1, name: 'Zed', department_id: 1, salary: 500 }, { id: 2, name: 'Amy', department_id: 1, salary: 500 }, { id: 3, name: 'Bob', department_id: 2, salary: 300 }],
            } }, expectedSql: "WITH ranked AS (SELECT e.*, ROW_NUMBER() OVER (PARTITION BY e.department_id ORDER BY e.salary DESC, e.id ASC) AS rn FROM employees e) SELECT d.name AS department_name, r.name AS employee_name, r.salary FROM departments d JOIN ranked r ON r.department_id = d.id AND r.rn = 1 ORDER BY department_name ASC" }),
            test('dept-hid-2', 'Single employee per department', { marks: 1, dataset: { tables: {
              departments: [{ id: 1, name: 'Only' }], employees: [{ id: 9, name: 'Solo', department_id: 1, salary: 42 }],
            } }, expectedSql: "WITH ranked AS (SELECT e.*, ROW_NUMBER() OVER (PARTITION BY e.department_id ORDER BY e.salary DESC, e.id ASC) AS rn FROM employees e) SELECT d.name AS department_name, r.name AS employee_name, r.salary FROM departments d JOIN ranked r ON r.department_id = d.id AND r.rn = 1 ORDER BY department_name ASC" }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Top Selling Products',
      'Joins and Relationships',
      'Intermediate',
      'Find the top five products by revenue from completed orders.',
      "Calculate units sold and revenue for each product from completed orders only. Revenue is quantity multiplied by product price. Return the top five products by revenue descending, then product name ascending. Columns: product_name, units_sold, revenue.",
      {
        businessScenario: 'The merchandising team wants a ranked revenue list for completed orders.',
        instructions: ['Join products, order_items, and orders.', 'Ignore cancelled or pending orders.', 'Limit the result to five products.'],
        expectedOutputColumns: ['product_name', 'units_sold', 'revenue'],
        starterQuery: '-- Rank products by completed-order revenue\nSELECT ',
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 40,
        hints: [hint('hint-1', 'Join order_items to orders and filter status before grouping.'), hint('hint-2', 'SUM(quantity * price) gives revenue; sort it descending.', 5)],
        schema: { name: 'shop', tables: [
          table('products', [pk('id'), col('name', 'TEXT', { notNull: true }), col('price', 'REAL', { notNull: true })]),
          table('orders', [pk('id'), col('status', 'TEXT', { notNull: true }), col('created_at', 'TEXT')]),
          table('order_items', [pk('id'), col('order_id', 'INTEGER', { notNull: true, references: fk('orders') }), col('product_id', 'INTEGER', { notNull: true, references: fk('products') }), col('quantity', 'INTEGER', { notNull: true })]),
        ] },
        initialDataset: { tables: {
          products: [{ id: 1, name: 'Keyboard', price: 50 }, { id: 2, name: 'Mouse', price: 25 }, { id: 3, name: 'Monitor', price: 200 }, { id: 4, name: 'Cable', price: 10 }],
          orders: [{ id: 1, status: 'completed', created_at: '2026-01-01' }, { id: 2, status: 'cancelled', created_at: '2026-01-02' }, { id: 3, status: 'completed', created_at: '2026-01-03' }],
          order_items: [{ id: 1, order_id: 1, product_id: 1, quantity: 2 }, { id: 2, order_id: 1, product_id: 2, quantity: 3 }, { id: 3, order_id: 2, product_id: 3, quantity: 5 }, { id: 4, order_id: 3, product_id: 3, quantity: 1 }, { id: 5, order_id: 3, product_id: 4, quantity: 4 }],
        } },
        testConfig: {
          publicTests: [test('prod-pub-1', 'Public sample', { visibility: 'public', expected: { columns: ['product_name', 'units_sold', 'revenue'], rows: [['Monitor', 1, 200], ['Keyboard', 2, 100], ['Mouse', 3, 75], ['Cable', 4, 40]] } })],
          hiddenTests: [
            test('prod-hid-1', 'Limit five and ignore cancelled', { marks: 2, dataset: { tables: {
              products: [{ id: 1, name: 'P1', price: 10 }, { id: 2, name: 'P2', price: 20 }, { id: 3, name: 'P3', price: 30 }, { id: 4, name: 'P4', price: 40 }, { id: 5, name: 'P5', price: 50 }, { id: 6, name: 'P6', price: 60 }],
              orders: [{ id: 1, status: 'completed', created_at: '2026-01-01' }, { id: 2, status: 'cancelled', created_at: '2026-01-02' }],
              order_items: [{ id: 1, order_id: 1, product_id: 1, quantity: 6 }, { id: 2, order_id: 1, product_id: 2, quantity: 5 }, { id: 3, order_id: 1, product_id: 3, quantity: 4 }, { id: 4, order_id: 1, product_id: 4, quantity: 3 }, { id: 5, order_id: 1, product_id: 5, quantity: 2 }, { id: 6, order_id: 1, product_id: 6, quantity: 1 }, { id: 7, order_id: 2, product_id: 6, quantity: 100 }],
            } }, expectedSql: "SELECT p.name AS product_name, SUM(oi.quantity) AS units_sold, SUM(oi.quantity * p.price) AS revenue FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id WHERE o.status = 'completed' GROUP BY p.id, p.name ORDER BY revenue DESC, product_name ASC LIMIT 5" }),
            test('prod-hid-2', 'No completed orders', { marks: 1, edgeCase: true, dataset: { tables: {
              products: [{ id: 1, name: 'P1', price: 10 }], orders: [{ id: 1, status: 'cancelled', created_at: '2026-01-01' }], order_items: [{ id: 1, order_id: 1, product_id: 1, quantity: 3 }],
            } }, expectedSql: "SELECT p.name AS product_name, SUM(oi.quantity) AS units_sold, SUM(oi.quantity * p.price) AS revenue FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id WHERE o.status = 'completed' GROUP BY p.id, p.name ORDER BY revenue DESC, product_name ASC LIMIT 5" }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Customer Retention Analysis',
      'Window Functions',
      'Advanced',
      'Find customers with completed orders in more than one calendar year.',
      "A retained customer has completed orders in at least two different calendar years. For each retained customer, return customer_name, total_orders (all completed orders), total_spent, first_order_date, and latest_order_date. Sort by total_spent descending, then customer_name ascending.",
      {
        businessScenario: 'The growth team wants a list of customers who returned and ordered again in a later year.',
        instructions: ['Use only completed orders.', 'Count distinct calendar years from created_at.', 'Include all completed orders in totals once a customer qualifies.'],
        expectedOutputColumns: ['customer_name', 'total_orders', 'total_spent', 'first_order_date', 'latest_order_date'],
        starterQuery: '-- Identify customers retained across multiple years\nWITH ',
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 60,
        hints: [hint('hint-1', 'Extract the order year with strftime("%Y", created_at).'), hint('hint-2', 'Use a CTE to find customers with at least two distinct order years.', 10)],
        schema: { name: 'crm', tables: [
          table('customers', [pk('id'), col('name', 'TEXT', { notNull: true }), col('signup_date', 'TEXT')]),
          table('orders', [pk('id'), col('customer_id', 'INTEGER', { notNull: true, references: fk('customers') }), col('total_amount', 'REAL', { notNull: true }), col('status', 'TEXT', { notNull: true }), col('created_at', 'TEXT', { notNull: true })]),
        ] },
        initialDataset: { tables: {
          customers: [{ id: 1, name: 'Alice', signup_date: '2024-01-01' }, { id: 2, name: 'Bob', signup_date: '2025-01-01' }, { id: 3, name: 'Carol', signup_date: '2024-06-01' }],
          orders: [
            { id: 1, customer_id: 1, total_amount: 100, status: 'completed', created_at: '2025-03-01' }, { id: 2, customer_id: 1, total_amount: 200, status: 'completed', created_at: '2026-02-01' },
            { id: 3, customer_id: 2, total_amount: 50, status: 'completed', created_at: '2026-01-15' }, { id: 4, customer_id: 3, total_amount: 75, status: 'completed', created_at: '2025-01-01' },
            { id: 5, customer_id: 3, total_amount: 80, status: 'completed', created_at: '2026-01-01' }, { id: 6, customer_id: 3, total_amount: 90, status: 'completed', created_at: '2026-06-01' },
            { id: 7, customer_id: 2, total_amount: 500, status: 'cancelled', created_at: '2024-01-01' },
          ],
        } },
        testConfig: {
          publicTests: [test('ret-pub-1', 'Public sample', { visibility: 'public', expected: { columns: ['customer_name', 'total_orders', 'total_spent', 'first_order_date', 'latest_order_date'], rows: [['Alice', 2, 300, '2025-03-01', '2026-02-01'], ['Carol', 3, 245, '2025-01-01', '2026-06-01']] } })],
          hiddenTests: [
            test('ret-hid-1', 'Cancelled orders do not create retention years', { marks: 2, dataset: { tables: {
              customers: [{ id: 1, name: 'A', signup_date: '2024-01-01' }, { id: 2, name: 'B', signup_date: '2024-01-01' }],
              orders: [{ id: 1, customer_id: 1, total_amount: 10, status: 'completed', created_at: '2025-05-01' }, { id: 2, customer_id: 1, total_amount: 20, status: 'cancelled', created_at: '2024-05-01' }, { id: 3, customer_id: 2, total_amount: 30, status: 'completed', created_at: '2024-05-01' }, { id: 4, customer_id: 2, total_amount: 40, status: 'completed', created_at: '2025-05-01' }],
            } }, expectedSql: "WITH yearly AS (SELECT o.customer_id, strftime('%Y', o.created_at) AS yr FROM orders o WHERE o.status = 'completed' GROUP BY o.customer_id, yr), repeaters AS (SELECT customer_id FROM yearly GROUP BY customer_id HAVING COUNT(*) >= 2) SELECT c.name AS customer_name, COUNT(o.id) AS total_orders, SUM(o.total_amount) AS total_spent, MIN(o.created_at) AS first_order_date, MAX(o.created_at) AS latest_order_date FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.status = 'completed' AND c.id IN (SELECT customer_id FROM repeaters) GROUP BY c.id, c.name ORDER BY total_spent DESC, customer_name ASC" }),
            test('ret-hid-2', 'No retained customers', { marks: 1, edgeCase: true, dataset: { tables: {
              customers: [{ id: 1, name: 'A', signup_date: '2024-01-01' }], orders: [{ id: 1, customer_id: 1, total_amount: 10, status: 'completed', created_at: '2026-01-01' }],
            } }, expectedSql: "WITH yearly AS (SELECT o.customer_id, strftime('%Y', o.created_at) AS yr FROM orders o WHERE o.status = 'completed' GROUP BY o.customer_id, yr), repeaters AS (SELECT customer_id FROM yearly GROUP BY customer_id HAVING COUNT(*) >= 2) SELECT c.name AS customer_name, COUNT(o.id) AS total_orders, SUM(o.total_amount) AS total_spent, MIN(o.created_at) AS first_order_date, MAX(o.created_at) AS latest_order_date FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.status = 'completed' AND c.id IN (SELECT customer_id FROM repeaters) GROUP BY c.id, c.name ORDER BY total_spent DESC, customer_name ASC" }),
          ],
        },
      },
    ),
  },

  // ---------------- QUERY DEBUGGING AND OPTIMIZATION ----------------
  {
    ...base(
      'Fix Incorrect JOIN',
      'Query Debugging',
      'Beginner',
      'Fix a query that drops customers with no completed orders.',
      "The starter query returns only customers who have completed orders. Fix it so every customer appears once, with completed_orders = 0 and total_spent = 0 when they have no completed orders. Ignore cancelled orders. Return name, completed_orders, total_spent, ordered by total_spent descending, then name ascending.",
      {
        businessScenario: 'Customer success needs a complete retention sheet that includes customers with zero completed orders.',
        instructions: ['Fix the JOIN type and the aggregate calculation.', 'Do not drop customers with only cancelled orders.', 'Preserve the required ordering and aliases.'],
        expectedOutputColumns: ['name', 'completed_orders', 'total_spent'],
        starterQuery: "SELECT c.name AS name, COUNT(o.id) AS completed_orders, SUM(o.total_amount) AS total_spent\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE o.status = 'completed'\nGROUP BY c.id, c.name\nORDER BY total_spent DESC, name ASC;",
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 25,
        hints: [hint('hint-1', 'Use a LEFT JOIN from customers to orders.'), hint('hint-2', 'Count only completed orders with a CASE expression inside the aggregate.', 5)],
        schema: { name: 'shop', tables: [
          table('customers', [pk('id'), col('name', 'TEXT', { notNull: true })]),
          table('orders', [pk('id'), col('customer_id', 'INTEGER', { notNull: true, references: fk('customers') }), col('total_amount', 'REAL', { notNull: true }), col('status', 'TEXT', { notNull: true })]),
        ] },
        initialDataset: { tables: {
          customers: [{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }, { id: 3, name: 'Carol' }],
          orders: [{ id: 1, customer_id: 1, total_amount: 100, status: 'completed' }, { id: 2, customer_id: 1, total_amount: 50, status: 'completed' }, { id: 3, customer_id: 2, total_amount: 200, status: 'cancelled' }],
        } },
        optimizationConfig: {
          initialQuery: "SELECT c.name AS name, COUNT(o.id) AS completed_orders, SUM(o.total_amount) AS total_spent\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE o.status = 'completed'\nGROUP BY c.id, c.name\nORDER BY total_spent DESC, name ASC;",
          expectedBehavior: 'All customers appear; non-completed orders never add to totals.',
          performanceWeight: 0.1,
        },
        testConfig: {
          publicTests: [test('join-pub-1', 'Public sample', { visibility: 'public', expected: { columns: ['name', 'completed_orders', 'total_spent'], rows: [['Alice', 2, 150], ['Bob', 0, 0], ['Carol', 0, 0]] } })],
          hiddenTests: [
            test('join-hid-1', 'Cancelled and mixed orders', { marks: 2, dataset: { tables: {
              customers: [{ id: 1, name: 'Zoe' }, { id: 2, name: 'Adam' }, { id: 3, name: 'Mia' }],
              orders: [{ id: 1, customer_id: 1, total_amount: 30, status: 'completed' }, { id: 2, customer_id: 1, total_amount: 70, status: 'cancelled' }, { id: 3, customer_id: 2, total_amount: 25, status: 'completed' }, { id: 4, customer_id: 3, total_amount: 90, status: 'pending' }],
            } }, expectedSql: "SELECT c.name AS name, COUNT(CASE WHEN o.status = 'completed' THEN 1 END) AS completed_orders, COALESCE(SUM(CASE WHEN o.status = 'completed' THEN o.total_amount ELSE 0 END), 0) AS total_spent FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name ORDER BY total_spent DESC, name ASC" }),
            test('join-hid-2', 'All customers without orders', { marks: 1, edgeCase: true, dataset: { tables: { customers: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }], orders: [] } }, expectedSql: "SELECT c.name AS name, COUNT(CASE WHEN o.status = 'completed' THEN 1 END) AS completed_orders, COALESCE(SUM(CASE WHEN o.status = 'completed' THEN o.total_amount ELSE 0 END), 0) AS total_spent FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name ORDER BY total_spent DESC, name ASC" }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Optimize Slow Filtering Query',
      'Query Optimization',
      'Intermediate',
      'Rewrite a year filter so the database can use the created_at index.',
      "The orders table has an index on created_at. The starter query wraps created_at in strftime, which prevents normal index use. Rewrite the query to return the same rows for orders created in calendar year 2026, preserving id, customer_id, total_amount and created_at ascending order. Use a range predicate on created_at.",
      {
        businessScenario: 'The order reporting query is slow because the year filter cannot use the existing index.',
        instructions: ['Return columns id, customer_id, total_amount.', 'Filter orders with created_at in 2026.', 'Order by created_at ascending.', 'Do not use strftime or YEAR on created_at.'],
        expectedOutputColumns: ['id', 'customer_id', 'total_amount'],
        starterQuery: "SELECT id, customer_id, total_amount\nFROM orders\nWHERE strftime('%Y', created_at) = '2026'\nORDER BY created_at ASC;",
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 35,
        hints: [hint('hint-1', 'Compare created_at directly against date boundaries.'), hint('hint-2', 'Use created_at >= "2026-01-01" AND created_at < "2027-01-01".', 5)],
        schema: { name: 'shop', tables: [
          table('orders', [pk('id'), col('customer_id', 'INTEGER', { notNull: true }), col('total_amount', 'REAL', { notNull: true }), col('created_at', 'TEXT', { notNull: true })], [{ name: 'idx_orders_created_at', columns: ['created_at'] }]),
        ] },
        initialDataset: { tables: { orders: [
          { id: 1, customer_id: 1, total_amount: 100, created_at: '2026-01-10' }, { id: 2, customer_id: 2, total_amount: 200, created_at: '2025-12-31' },
          { id: 3, customer_id: 1, total_amount: 50, created_at: '2026-03-05' }, { id: 4, customer_id: 3, total_amount: 75, created_at: '2026-02-02' }, { id: 5, customer_id: 2, total_amount: 25, created_at: '2026-12-31' },
        ] } },
        optimizationConfig: {
          initialQuery: "SELECT id, customer_id, total_amount\nFROM orders\nWHERE strftime('%Y', created_at) = '2026'\nORDER BY created_at ASC;",
          expectedBehavior: 'Same rows as the original query, with a range filter that can use idx_orders_created_at.',
          requiredIndexes: ['idx_orders_created_at'],
          performanceWeight: 0.15,
        },
        testConfig: {
          publicTests: [test('filter-pub-1', 'Public sample', { visibility: 'public', comparison: { ordered: true }, expected: { columns: ['id', 'customer_id', 'total_amount'], rows: [[1, 1, 100], [4, 3, 75], [3, 1, 50], [5, 2, 25]] } })],
          hiddenTests: [
            test('filter-hid-1', 'Boundary timestamps', { marks: 2, comparison: { ordered: true }, dataset: { tables: { orders: [
              { id: 10, customer_id: 1, total_amount: 10, created_at: '2026-01-01 00:00:00' }, { id: 11, customer_id: 1, total_amount: 20, created_at: '2025-12-31 23:59:59' }, { id: 12, customer_id: 2, total_amount: 30, created_at: '2027-01-01 00:00:00' }, { id: 13, customer_id: 2, total_amount: 40, created_at: '2026-06-15 12:00:00' },
            ] } }, expectedSql: "SELECT id, customer_id, total_amount FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01' ORDER BY created_at ASC" }),
            test('filter-hid-2', 'No rows in target year', { marks: 1, edgeCase: true, comparison: { ordered: true }, dataset: { tables: { orders: [{ id: 1, customer_id: 1, total_amount: 10, created_at: '2024-01-01' }] } }, expectedSql: "SELECT id, customer_id, total_amount FROM orders WHERE created_at >= '2026-01-01' AND created_at < '2027-01-01' ORDER BY created_at ASC" }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Improve Aggregation Query',
      'Aggregation and Grouping',
      'Intermediate',
      'Fix and optimize a correlated aggregate query for 2026 sales.',
      "Return each region's total_sales and average_sale for sales in 2026. The starter query includes older years in the correlated total_sales subquery and repeats work for each row. Rewrite it as one efficient aggregation query. Sort by region ascending. Columns: region, total_sales, average_sale.",
      {
        businessScenario: 'Regional managers need accurate 2026 totals without the slow correlated subquery.',
        instructions: ['Only include 2026 sales for both total and average.', 'Use one aggregation instead of a correlated subquery.', 'Sort by region ascending.'],
        expectedOutputColumns: ['region', 'total_sales', 'average_sale'],
        starterQuery: "SELECT s1.region,\n  (SELECT SUM(s2.amount) FROM sales s2 WHERE s2.region = s1.region) AS total_sales,\n  AVG(s1.amount) AS average_sale\nFROM sales s1\nWHERE s1.sale_date >= '2026-01-01' AND s1.sale_date < '2027-01-01'\nGROUP BY s1.region\nORDER BY s1.region ASC;",
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 35,
        hints: [hint('hint-1', 'Filter to 2026 in the WHERE clause once, then GROUP BY region.'), hint('hint-2', 'SUM(amount) and AVG(amount) compute both measures in the same pass.', 5)],
        schema: { name: 'salesdb', tables: [
          table('sales', [pk('id'), col('region', 'TEXT', { notNull: true }), col('amount', 'REAL', { notNull: true }), col('sale_date', 'TEXT', { notNull: true })], [{ name: 'idx_sales_sale_date', columns: ['sale_date'] }]),
        ] },
        initialDataset: { tables: { sales: [
          { id: 1, region: 'North', amount: 100, sale_date: '2026-01-15' }, { id: 2, region: 'North', amount: 300, sale_date: '2026-02-15' },
          { id: 3, region: 'North', amount: 1000, sale_date: '2025-12-01' }, { id: 4, region: 'South', amount: 500, sale_date: '2026-01-10' }, { id: 5, region: 'South', amount: 700, sale_date: '2026-03-10' },
        ] } },
        optimizationConfig: {
          initialQuery: "SELECT s1.region,\n  (SELECT SUM(s2.amount) FROM sales s2 WHERE s2.region = s1.region) AS total_sales,\n  AVG(s1.amount) AS average_sale\nFROM sales s1\nWHERE s1.sale_date >= '2026-01-01' AND s1.sale_date < '2027-01-01'\nGROUP BY s1.region\nORDER BY s1.region ASC;",
          expectedBehavior: 'Correct 2026 totals and averages, computed in one aggregation pass.',
          performanceWeight: 0.1,
        },
        testConfig: {
          publicTests: [test('agg-pub-1', 'Public sample', { visibility: 'public', comparison: { ordered: true, numericTolerance: 0.01 }, expected: { columns: ['region', 'total_sales', 'average_sale'], rows: [['North', 400, 200], ['South', 1200, 600]] } })],
          hiddenTests: [
            test('agg-hid-1', 'Region with only older sales is excluded', { marks: 2, comparison: { ordered: true, numericTolerance: 0.01 }, dataset: { tables: { sales: [
              { id: 1, region: 'East', amount: 50, sale_date: '2026-05-01' }, { id: 2, region: 'East', amount: 150, sale_date: '2026-06-01' }, { id: 3, region: 'West', amount: 900, sale_date: '2025-01-01' },
            ] } }, expectedSql: "SELECT region, SUM(amount) AS total_sales, AVG(amount) AS average_sale FROM sales WHERE sale_date >= '2026-01-01' AND sale_date < '2027-01-01' GROUP BY region ORDER BY region ASC" }),
            test('agg-hid-2', 'Rounding of average', { marks: 1, comparison: { ordered: true, numericTolerance: 0.01 }, dataset: { tables: { sales: [
              { id: 1, region: 'A', amount: 10, sale_date: '2026-01-01' }, { id: 2, region: 'A', amount: 20, sale_date: '2026-01-02' }, { id: 3, region: 'A', amount: 33, sale_date: '2026-01-03' },
            ] } }, expectedSql: "SELECT region, SUM(amount) AS total_sales, AVG(amount) AS average_sale FROM sales WHERE sale_date >= '2026-01-01' AND sale_date < '2027-01-01' GROUP BY region ORDER BY region ASC" }),
          ],
        },
      },
    ),
  },
  {
    ...base(
      'Optimize Large Dataset Query',
      'Indexing',
      'Advanced',
      'Rewrite a purchase-count query to use the composite event index.',
      "The events table has a composite index on (event_type, created_at). The starter query uses LIKE with a leading wildcard and date functions, so it cannot use the index correctly and also matches event types such as refund_purchase. Rewrite it to count only event_type = 'purchase' events from 2026-01-01 up to but not including 2026-07-01. Return each user's name and purchase_count, ordered by purchase_count descending, then name ascending.",
      {
        businessScenario: 'Product analytics needs a fast, accurate first-half 2026 purchase count per user.',
        instructions: ['Use equality on event_type and a range on created_at.', 'Include only events in the first half of 2026.', 'Return columns name, purchase_count.'],
        expectedOutputColumns: ['name', 'purchase_count'],
        starterQuery: "SELECT u.name AS name, COUNT(*) AS purchase_count\nFROM events e\nJOIN users u ON u.id = e.user_id\nWHERE e.event_type LIKE '%purchase%'\n  AND strftime('%Y-%m', e.created_at) >= '2026-01'\n  AND strftime('%Y-%m', e.created_at) < '2026-07'\nGROUP BY u.id, u.name\nORDER BY purchase_count DESC, name ASC;",
        allowedOperations: ['SELECT'],
        readOnly: true,
        durationMinutes: 50,
        hints: [hint('hint-1', 'Replace LIKE with event_type = "purchase".'), hint('hint-2', 'Use created_at >= "2026-01-01" AND created_at < "2026-07-01".', 10)],
        schema: { name: 'analytics', tables: [
          table('users', [pk('id'), col('name', 'TEXT', { notNull: true }), col('email', 'TEXT', { unique: true })]),
          table('events', [pk('id'), col('user_id', 'INTEGER', { notNull: true, references: fk('users') }), col('event_type', 'TEXT', { notNull: true }), col('created_at', 'TEXT', { notNull: true })], [{ name: 'idx_events_type_created', columns: ['event_type', 'created_at'] }]),
        ] },
        initialDataset: { tables: {
          users: [{ id: 1, name: 'Alice', email: 'a@x.com' }, { id: 2, name: 'Bob', email: 'b@x.com' }, { id: 3, name: 'Carol', email: 'c@x.com' }],
          events: [
            { id: 1, user_id: 1, event_type: 'purchase', created_at: '2026-01-10' }, { id: 2, user_id: 1, event_type: 'purchase', created_at: '2026-03-05' },
            { id: 3, user_id: 1, event_type: 'view', created_at: '2026-02-01' }, { id: 4, user_id: 1, event_type: 'purchase', created_at: '2025-12-31' }, { id: 5, user_id: 1, event_type: 'purchase', created_at: '2026-07-01' },
            { id: 6, user_id: 2, event_type: 'purchase', created_at: '2026-02-15' }, { id: 7, user_id: 2, event_type: 'purchase', created_at: '2026-06-30' },
            { id: 8, user_id: 3, event_type: 'refund_purchase', created_at: '2026-03-01' }, { id: 9, user_id: 3, event_type: 'purchase', created_at: '2026-04-01' },
          ],
        } },
        optimizationConfig: {
          initialQuery: "SELECT u.name AS name, COUNT(*) AS purchase_count\nFROM events e\nJOIN users u ON u.id = e.user_id\nWHERE e.event_type LIKE '%purchase%'\n  AND strftime('%Y-%m', e.created_at) >= '2026-01'\n  AND strftime('%Y-%m', e.created_at) < '2026-07'\nGROUP BY u.id, u.name\nORDER BY purchase_count DESC, name ASC;",
          expectedBehavior: 'Exact purchase counts for first-half 2026 while using idx_events_type_created.',
          requiredIndexes: ['idx_events_type_created'],
          performanceWeight: 0.15,
        },
        testConfig: {
          publicTests: [test('event-pub-1', 'Public sample', { visibility: 'public', expected: { columns: ['name', 'purchase_count'], rows: [['Alice', 2], ['Bob', 2], ['Carol', 1]] } })],
          hiddenTests: [
            test('event-hid-1', 'Boundaries and refund_purchase', { marks: 2, dataset: { tables: {
              users: [{ id: 1, name: 'Zoe', email: 'z@x.com' }, { id: 2, name: 'Adam', email: 'a@x.com' }],
              events: [
                { id: 1, user_id: 1, event_type: 'purchase', created_at: '2026-01-01 00:00:00' }, { id: 2, user_id: 1, event_type: 'purchase', created_at: '2026-06-30 23:59:59' },
                { id: 3, user_id: 1, event_type: 'purchase', created_at: '2026-07-01 00:00:00' }, { id: 4, user_id: 2, event_type: 'refund_purchase', created_at: '2026-02-01' }, { id: 5, user_id: 2, event_type: 'purchase', created_at: '2026-02-10' },
              ],
            } }, expectedSql: "SELECT u.name AS name, COUNT(*) AS purchase_count FROM events e JOIN users u ON u.id = e.user_id WHERE e.event_type = 'purchase' AND e.created_at >= '2026-01-01' AND e.created_at < '2026-07-01' GROUP BY u.id, u.name ORDER BY purchase_count DESC, name ASC" }),
            test('event-hid-2', 'No matching events', { marks: 1, edgeCase: true, dataset: { tables: { users: [{ id: 1, name: 'A', email: 'a@x.com' }], events: [{ id: 1, user_id: 1, event_type: 'view', created_at: '2026-01-01' }] } }, expectedSql: "SELECT u.name AS name, COUNT(*) AS purchase_count FROM events e JOIN users u ON u.id = e.user_id WHERE e.event_type = 'purchase' AND e.created_at >= '2026-01-01' AND e.created_at < '2026-07-01' GROUP BY u.id, u.name ORDER BY purchase_count DESC, name ASC" }),
          ],
        },
      },
    ),
  },

  // ---------------- DATABASE DESIGN ----------------
  {
    ...base(
      'Library Management System',
      'Database Design',
      'Beginner',
      'Design tables for library members, books, and loans.',
      'Design a database for a library. Members borrow books through loan records. The design must support members, books, and loans. Each member has a unique email. Each book has a unique ISBN. A loan connects one member and one book, with loan_date, due_date, and return_date.',
      {
        businessScenario: 'A small library wants to replace spreadsheets with a relational schema.',
        instructions: ['Create tables and add primary keys.', 'Add foreign keys from loans to members and books.', 'Make member email and book ISBN unique.', 'Add indexes on the foreign keys in loans.'],
        expectedOutputColumns: [],
        starterQuery: '',
        readOnly: false,
        allowedOperations: ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'],
        durationMinutes: 45,
        hints: [hint('hint-1', 'Create members, books, and loans tables.'), hint('hint-2', 'loans needs member_id and book_id foreign keys.', 5)],
        designConfig: {
          requiredEntities: [
            { name: 'members', aliases: ['member', 'library_members'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'email'] },
            { name: 'books', aliases: ['book'], requiredColumns: [{ name: 'id', type: 'number' }, 'title', 'isbn', 'author'] },
            { name: 'loans', aliases: ['loan', 'borrowings'], requiredColumns: [{ name: 'id', type: 'number' }, 'member_id', 'book_id', 'loan_date', 'due_date', 'return_date'] },
          ],
          optionalEntities: [{ name: 'categories' }, { name: 'fines' }],
          requiredRelationships: [
            { fromTable: 'loans', fromColumn: 'member_id', toTable: 'members', toColumn: 'id', type: 'many-to-one' },
            { fromTable: 'loans', fromColumn: 'book_id', toTable: 'books', toColumn: 'id', type: 'many-to-one' },
          ],
          requiredConstraints: [
            { table: 'members', type: 'unique', column: 'email' },
            { table: 'books', type: 'unique', column: 'isbn' },
            { table: 'loans', type: 'notNull', column: 'member_id' },
            { table: 'loans', type: 'notNull', column: 'book_id' },
          ],
          requiredIndexes: [{ table: 'loans', column: 'member_id' }, { table: 'loans', column: 'book_id' }],
          hiddenRules: [{ rule: 'requiresTable', table: 'loans' }, { rule: 'requiresColumn', table: 'loans', column: 'return_date' }],
          normalizationLevel: '3NF',
        },
      },
    ),
  },
  {
    ...base(
      'E-commerce Database Design',
      'Database Design',
      'Intermediate',
      'Design an online shop schema with customers, products, orders, and payments.',
      'Design a database for an online shopping platform. The system must support customers, product categories, products, orders, order items, and payments. An order belongs to one customer. An order can contain many products through order items with quantity and unit price. Products belong to a category. Payments belong to orders with amount, method, and status.',
      {
        businessScenario: 'An online store needs a normalized schema for orders and payments.',
        instructions: ['Create all core tables with primary keys.', 'Connect orders to customers, order items to orders/products, products to categories, and payments to orders.', 'Add unique constraints for customer email and product SKU.', 'Add indexes on order_items.order_id and payments.order_id.'],
        expectedOutputColumns: [],
        starterQuery: '',
        readOnly: false,
        allowedOperations: ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'],
        durationMinutes: 70,
        hints: [hint('hint-1', 'A many-to-many relationship between orders and products needs an order_items junction table.'), hint('hint-2', 'Store quantity and unit_price on order_items, not on products.', 10)],
        designConfig: {
          requiredEntities: [
            { name: 'customers', aliases: ['customer'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'email'] },
            { name: 'categories', aliases: ['category'], requiredColumns: [{ name: 'id', type: 'number' }, 'name'] },
            { name: 'products', aliases: ['product'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'price', 'sku', 'category_id'] },
            { name: 'orders', aliases: ['order'], requiredColumns: [{ name: 'id', type: 'number' }, 'customer_id', 'status', 'total_amount', 'created_at'] },
            { name: 'order_items', aliases: ['order_item'], requiredColumns: [{ name: 'id', type: 'number' }, 'order_id', 'product_id', 'quantity', 'unit_price'] },
            { name: 'payments', aliases: ['payment'], requiredColumns: [{ name: 'id', type: 'number' }, 'order_id', 'amount', 'method', 'status'] },
          ],
          optionalEntities: [{ name: 'reviews' }, { name: 'shipping_addresses' }],
          requiredRelationships: [
            { fromTable: 'products', fromColumn: 'category_id', toTable: 'categories', toColumn: 'id' },
            { fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' },
            { fromTable: 'order_items', fromColumn: 'order_id', toTable: 'orders', toColumn: 'id' },
            { fromTable: 'order_items', fromColumn: 'product_id', toTable: 'products', toColumn: 'id' },
            { fromTable: 'payments', fromColumn: 'order_id', toTable: 'orders', toColumn: 'id' },
          ],
          requiredConstraints: [
            { table: 'customers', type: 'unique', column: 'email' },
            { table: 'products', type: 'unique', column: 'sku' },
            { table: 'order_items', type: 'notNull', column: 'quantity' },
            { table: 'payments', type: 'notNull', column: 'amount' },
          ],
          requiredIndexes: [{ table: 'order_items', column: 'order_id' }, { table: 'payments', column: 'order_id' }],
          hiddenRules: [{ rule: 'requiresTable', table: 'order_items' }, { rule: 'requiresColumn', table: 'order_items', column: 'quantity' }],
          normalizationLevel: '3NF',
        },
      },
    ),
  },
  {
    ...base(
      'Hospital Management Database',
      'ER Modeling',
      'Intermediate',
      'Model patients, doctors, appointments, and prescriptions.',
      'Design a database for a hospital. The system must store patients, doctors, appointments, and prescriptions. A doctor has one specialization. An appointment links one patient and one doctor and has a date and status. A prescription belongs to an appointment and stores medicine and dosage.',
      {
        businessScenario: 'A clinic needs an ER model for scheduling and prescriptions.',
        instructions: ['Create tables with primary keys.', 'Connect appointments to patients and doctors.', 'Connect prescriptions to appointments.', 'Add an index on appointments.doctor_id and make patient email unique.'],
        expectedOutputColumns: [],
        starterQuery: '',
        readOnly: false,
        allowedOperations: ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'],
        durationMinutes: 60,
        hints: [hint('hint-1', 'appointments is the junction between patients and doctors, with its own id and appointment_date.'), hint('hint-2', 'prescriptions references appointments, not patients directly.', 10)],
        designConfig: {
          requiredEntities: [
            { name: 'patients', aliases: ['patient'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'email', 'phone'] },
            { name: 'doctors', aliases: ['doctor'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'specialization'] },
            { name: 'appointments', aliases: ['appointment'], requiredColumns: [{ name: 'id', type: 'number' }, 'patient_id', 'doctor_id', 'appointment_date', 'status'] },
            { name: 'prescriptions', aliases: ['prescription'], requiredColumns: [{ name: 'id', type: 'number' }, 'appointment_id', 'medicine', 'dosage'] },
          ],
          optionalEntities: [{ name: 'departments' }, { name: 'bills' }],
          requiredRelationships: [
            { fromTable: 'appointments', fromColumn: 'patient_id', toTable: 'patients', toColumn: 'id' },
            { fromTable: 'appointments', fromColumn: 'doctor_id', toTable: 'doctors', toColumn: 'id' },
            { fromTable: 'prescriptions', fromColumn: 'appointment_id', toTable: 'appointments', toColumn: 'id' },
          ],
          requiredConstraints: [
            { table: 'patients', type: 'unique', column: 'email' },
            { table: 'appointments', type: 'notNull', column: 'appointment_date' },
            { table: 'prescriptions', type: 'notNull', column: 'medicine' },
          ],
          requiredIndexes: [{ table: 'appointments', column: 'doctor_id' }, { table: 'prescriptions', column: 'appointment_id' }],
          hiddenRules: [{ rule: 'requiresTable', table: 'appointments' }, { rule: 'requiresColumn', table: 'appointments', column: 'appointment_date' }],
          normalizationLevel: '3NF',
        },
      },
    ),
  },
  {
    ...base(
      'Food Delivery Database',
      'Database Design',
      'Advanced',
      'Design a food delivery platform with restaurants, menus, orders, and deliveries.',
      'Design a database for a food delivery platform. Support customers, restaurants, menu items, orders, order items, delivery partners, and deliveries. Menus belong to restaurants. Orders belong to customers and restaurants. Order items link orders to menu items with quantity and unit price. Each delivery links one order and one delivery partner with status and delivered_at.',
      {
        businessScenario: 'A delivery startup needs a schema that handles multi-item orders and courier assignment.',
        instructions: ['Create normalized tables with primary keys.', 'Use order_items as a junction between orders and menu_items.', 'Add foreign keys for deliveries, orders, menu items, and restaurants.', 'Add indexes on orders.customer_id, order_items.order_id, and deliveries.order_id.'],
        expectedOutputColumns: [],
        starterQuery: '',
        readOnly: false,
        allowedOperations: ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'],
        durationMinutes: 80,
        hints: [hint('hint-1', 'Separate restaurants from menu_items; menu items should reference restaurants.'), hint('hint-2', 'deliveries is one-to-one or many-to-one with orders and references delivery_partners.', 10)],
        designConfig: {
          requiredEntities: [
            { name: 'customers', aliases: ['customer'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'email', 'phone'] },
            { name: 'restaurants', aliases: ['restaurant'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'address'] },
            { name: 'menu_items', aliases: ['menu_item', 'menuitems'], requiredColumns: [{ name: 'id', type: 'number' }, 'restaurant_id', 'name', 'price'] },
            { name: 'orders', aliases: ['order'], requiredColumns: [{ name: 'id', type: 'number' }, 'customer_id', 'restaurant_id', 'status', 'total_amount', 'created_at'] },
            { name: 'order_items', aliases: ['order_item'], requiredColumns: [{ name: 'id', type: 'number' }, 'order_id', 'menu_item_id', 'quantity', 'unit_price'] },
            { name: 'delivery_partners', aliases: ['delivery_partner', 'couriers'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'phone', 'vehicle_type'] },
            { name: 'deliveries', aliases: ['delivery'], requiredColumns: [{ name: 'id', type: 'number' }, 'order_id', 'partner_id', 'status', 'delivered_at'] },
          ],
          optionalEntities: [{ name: 'coupons' }, { name: 'ratings' }],
          requiredRelationships: [
            { fromTable: 'menu_items', fromColumn: 'restaurant_id', toTable: 'restaurants', toColumn: 'id' },
            { fromTable: 'orders', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' },
            { fromTable: 'orders', fromColumn: 'restaurant_id', toTable: 'restaurants', toColumn: 'id' },
            { fromTable: 'order_items', fromColumn: 'order_id', toTable: 'orders', toColumn: 'id' },
            { fromTable: 'order_items', fromColumn: 'menu_item_id', toTable: 'menu_items', toColumn: 'id' },
            { fromTable: 'deliveries', fromColumn: 'order_id', toTable: 'orders', toColumn: 'id' },
            { fromTable: 'deliveries', fromColumn: 'partner_id', toTable: 'delivery_partners', toColumn: 'id' },
          ],
          requiredConstraints: [
            { table: 'customers', type: 'unique', column: 'email' },
            { table: 'order_items', type: 'notNull', column: 'quantity' },
            { table: 'deliveries', type: 'notNull', column: 'status' },
          ],
          requiredIndexes: [{ table: 'orders', column: 'customer_id' }, { table: 'order_items', column: 'order_id' }, { table: 'deliveries', column: 'order_id' }],
          hiddenRules: [{ rule: 'requiresTable', table: 'order_items' }, { rule: 'requiresColumn', table: 'deliveries', column: 'status' }],
          normalizationLevel: '3NF',
        },
      },
    ),
  },
  {
    ...base(
      'Social Media Database',
      'Database Design',
      'Advanced',
      'Design users, posts, comments, likes, and follower relationships.',
      'Design a database for a social media app. Support users, posts, comments, likes, and follows. A post belongs to a user. A comment belongs to a post and a user. Likes are a many-to-many relationship between users and posts. Follows are a many-to-many relationship between followers and followed users. Include timestamps where useful.',
      {
        businessScenario: 'A social platform needs a schema for feeds, engagement, and social graph.',
        instructions: ['Create users, posts, comments, likes, and follows.', 'Use junction tables for likes and follows.', 'Add foreign keys for all relationships.', 'Add indexes on likes.post_id and follows.follower_id.'],
        expectedOutputColumns: [],
        starterQuery: '',
        readOnly: false,
        allowedOperations: ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'],
        durationMinutes: 80,
        hints: [hint('hint-1', 'likes needs user_id and post_id foreign keys; add a unique constraint to stop duplicate likes.'), hint('hint-2', 'follows needs follower_id and following_id, both referencing users.id.', 10)],
        designConfig: {
          requiredEntities: [
            { name: 'users', aliases: ['user'], requiredColumns: [{ name: 'id', type: 'number' }, 'username', 'email'] },
            { name: 'posts', aliases: ['post'], requiredColumns: [{ name: 'id', type: 'number' }, 'user_id', 'content', 'created_at'] },
            { name: 'comments', aliases: ['comment'], requiredColumns: [{ name: 'id', type: 'number' }, 'post_id', 'user_id', 'content', 'created_at'] },
            { name: 'likes', aliases: ['like'], requiredColumns: [{ name: 'id', type: 'number' }, 'user_id', 'post_id', 'created_at'] },
            { name: 'follows', aliases: ['follow'], requiredColumns: [{ name: 'id', type: 'number' }, 'follower_id', 'following_id', 'created_at'] },
          ],
          optionalEntities: [{ name: 'messages' }, { name: 'notifications' }],
          requiredRelationships: [
            { fromTable: 'posts', fromColumn: 'user_id', toTable: 'users', toColumn: 'id' },
            { fromTable: 'comments', fromColumn: 'post_id', toTable: 'posts', toColumn: 'id' },
            { fromTable: 'comments', fromColumn: 'user_id', toTable: 'users', toColumn: 'id' },
            { fromTable: 'likes', fromColumn: 'user_id', toTable: 'users', toColumn: 'id' },
            { fromTable: 'likes', fromColumn: 'post_id', toTable: 'posts', toColumn: 'id' },
            { fromTable: 'follows', fromColumn: 'follower_id', toTable: 'users', toColumn: 'id' },
            { fromTable: 'follows', fromColumn: 'following_id', toTable: 'users', toColumn: 'id' },
          ],
          requiredConstraints: [
            { table: 'users', type: 'unique', column: 'email' },
            { table: 'users', type: 'unique', column: 'username' },
            { table: 'likes', type: 'notNull', column: 'user_id' },
            { table: 'follows', type: 'notNull', column: 'follower_id' },
          ],
          requiredIndexes: [{ table: 'likes', column: 'post_id' }, { table: 'follows', column: 'follower_id' }],
          hiddenRules: [{ rule: 'requiresTable', table: 'likes' }, { rule: 'requiresTable', table: 'follows' }],
          normalizationLevel: '3NF',
        },
      },
    ),
  },
  {
    ...base(
      'Normalize Student Registration Data',
      'Normalization',
      'Intermediate',
      'Decompose an unnormalized registration table into 3NF tables.',
      'The source table student_registrations has repeating course data and transitive dependencies: student_id determines student_name and student_email; course_id determines course_name and instructor_id; instructor_id determines instructor_name and instructor_email; student_id + course_id determine enrollment_date and grade. Decompose it into 3NF tables for students, instructors, courses, and enrollments. Add primary keys, foreign keys, and unique email constraints. Target normal form: 3NF.',
      {
        businessScenario: 'A college registration spreadsheet mixes students, courses, instructors, and enrollments in one table.',
        instructions: ['Create separate tables for students, instructors, courses, and enrollments.', 'Connect courses to instructors and enrollments to students and courses.', 'Make student and instructor email unique.', 'Add indexes on enrollments.student_id and enrollments.course_id.'],
        expectedOutputColumns: [],
        starterQuery: '',
        readOnly: false,
        allowedOperations: ['SELECT', 'CREATE', 'ALTER', 'INDEX', 'TRANSACTION'],
        durationMinutes: 60,
        hints: [hint('hint-1', 'student_registrations contains data about four different entities.'), hint('hint-2', 'Enrollments should store only student_id, course_id, enrollment_date, and grade.', 10)],
        normalizationConfig: {
          targetNormalForm: '3NF',
          initialTables: [
            { name: 'student_registrations', columns: [
              { name: 'student_id', type: 'INTEGER', primaryKey: true }, { name: 'student_name', type: 'TEXT' }, { name: 'student_email', type: 'TEXT' },
              { name: 'course_id', type: 'INTEGER' }, { name: 'course_name', type: 'TEXT' }, { name: 'instructor_id', type: 'INTEGER' }, { name: 'instructor_name', type: 'TEXT' },
              { name: 'instructor_email', type: 'TEXT' }, { name: 'enrollment_date', type: 'TEXT' }, { name: 'grade', type: 'TEXT' },
            ] },
          ],
          functionalDependencies: [
            { determinant: ['student_id'], dependent: ['student_name', 'student_email'] },
            { determinant: ['course_id'], dependent: ['course_name', 'instructor_id'] },
            { determinant: ['instructor_id'], dependent: ['instructor_name', 'instructor_email'] },
            { determinant: ['student_id', 'course_id'], dependent: ['enrollment_date', 'grade'] },
          ],
          requiredTables: [
            { name: 'students', aliases: ['student'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'email'] },
            { name: 'instructors', aliases: ['instructor'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'email'] },
            { name: 'courses', aliases: ['course'], requiredColumns: [{ name: 'id', type: 'number' }, 'name', 'instructor_id'] },
            { name: 'enrollments', aliases: ['enrollment'], requiredColumns: [{ name: 'id', type: 'number' }, 'student_id', 'course_id', 'enrollment_date', 'grade'] },
          ],
          requiredRelationships: [
            { fromTable: 'courses', fromColumn: 'instructor_id', toTable: 'instructors', toColumn: 'id' },
            { fromTable: 'enrollments', fromColumn: 'student_id', toTable: 'students', toColumn: 'id' },
            { fromTable: 'enrollments', fromColumn: 'course_id', toTable: 'courses', toColumn: 'id' },
          ],
          requiredConstraints: [
            { table: 'students', type: 'unique', column: 'email' },
            { table: 'instructors', type: 'unique', column: 'email' },
            { table: 'enrollments', type: 'notNull', column: 'student_id' },
            { table: 'enrollments', type: 'notNull', column: 'course_id' },
          ],
          requiredIndexes: [{ table: 'enrollments', column: 'student_id' }, { table: 'enrollments', column: 'course_id' }],
          hiddenValidationRules: [{ rule: 'requiresTable', table: 'enrollments' }, { rule: 'requiresColumn', table: 'courses', column: 'instructor_id' }],
        },
        designConfig: { normalizationLevel: '3NF', requiredEntities: [], requiredRelationships: [], requiredConstraints: [], requiredIndexes: [], hiddenRules: [] },
      },
    ),
  },
];
