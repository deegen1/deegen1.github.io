/*------------------------------------------------------------------------------


vector.js - v3.18

Copyright 2024 Alec Dee - MIT license - SPDX: MIT
2dee.net - akdee144@gmail.com


--------------------------------------------------------------------------------
Notes


Array() is faster than Float64Array().
isNaN([1])=true
(A*u)*b = u*(A^t*b)


--------------------------------------------------------------------------------
History


1.00
     Initial vector class.
1.06
     Fixed an infinite loop for 0-length vectors in vector.randomize().
2.00
     Added matrix class and mat-vec multiplication.
     Remade vector.mul() to accept scalars and vectors.
     Simplified vector add(), sub(), etc.
3.00
     Added transform class for affine transformations.
     Added vector comparison ops: cmp, min, max, imin, imax.
     Added matrix.inv().
     Vectors now check most inputs.
     Vector normalization returns NaNs instead of a random unit vector.
3.01
     Corrected Matrix.fromangles() when given a single number.
     Added matrix determinants.
3.02
     Added Transform.set().
3.03
     Transform.set allows Transform() init arguments.
     Transform.shift allows applying the matrix to the shift.
     Added aliases to Transform arguments.
3.04
     Normalize will once again return a random vector if mag<eps.
3.05
     Added index section and export.
3.07
     Added matrix transpose.
3.08
     Simplified Transform constructor.
3.09
     Added sanity checks to Transform constructor.
3.10
     Added Matrix.imul().
     Matrix.set() can now resize dimensions.
     Matrix.one() only writes to each element once.
     Removed dictionary debug checking from Transform constructor.
     Optimized scalemat().
3.11
     Slightly optimized mat*mat operations.
     Transform.apply() is 25% faster by removing duplicate allocations.
3.12
     Slightly optimized Matrix.inv() and det().
     Added Matrix.invert().
3.13
     Vector.set() now resizes.
3.14
     Removed Vector.sanitize(). Length checks are performed in each function.
     Vectors can be created without initializing. This is 5% to 20% faster.
     Matrices can be created without initializing.
3.15
     Fixed a bug when calling Matrix.set() on an array.
3.16
     Optimized Transform.rotatemat().
     det() now reuses a temp buffer. This is 2x as fast for a 3x3 matrix.
3.17
     Added Matrix neg, add, and sub.
3.18
     Refined types allowed for set().
     Added Matrix.tostring() and added precision to Vector.tostring().
     Unrolled Transform.apply() for vectors.


--------------------------------------------------------------------------------
TODO


Keep under 20kb, minus header.

Test suite.
Article on random angle generation.

static cross(vecs) {
	let dim=vecs.length+1;
	let ret=new Vector(dim);
	if (dim<2) {return ret;}
	let m=new Matrix(dim-1,dim-1);
	let elem=m.elem;
	for (let i=0;i<dim;i++) {
		let k=0;
		for (let v of vecs) {
			for (let c=0;c<dim;d++) {
				if (c===i) {continue;}
				elem[k++]=v[c];
			}
		}
		let x=m.det();
		ret[i]=(i&1)?-x:x;
	}
	return ret;
}


*/
/* npx eslint vector.js -c ../../standards/eslint.js */


import {Random} from "./library.js";


//---------------------------------------------------------------------------------
// Vector - v3.18


export class Vector extends Array {

	static rnd=new Random();


	constructor(elem,init=true) {
		let len=elem.length;
		super(len??elem);
		if (init) {this.set(len?elem:0);}
	}


	tostring(prec=3) {return "["+this.map(x=>x.toFixed(prec)).join(", ")+"]";}
	toString(prec) {return this.tostring(prec);}


	set(v=0) {
		let len=this.length,vlen=v.length;
		if ((typeof v)==="object" && vlen!==undefined) {
			if (len!==vlen) {this.length=vlen;}
			for (let i=0;i<vlen;i++) {this[i]=v[i];}
		} else if ((typeof v)==="number") {
			for (let i=0;i<len;i++) {this[i]=v;}
		} else {
			throw `Unrecognized vector type: ${typeof v}`;
		}
		return this;
	}


	copy() {return new Vector(this);}


	// ----------------------------------------
	// Algebra


	ineg() {
		let u=this,len=this.length;
		for (let i=0;i<len;i++) {u[i]=-u[i];}
		return this;
	}


	neg() {
		let len=this.length;
		let u=this,r=new Vector(len,false);
		for (let i=0;i<len;i++) {r[i]=-u[i];}
		return r;
	}


	iadd(v) {
		// u+=v
		let ulen=this.length,vlen=v.length;
		if (ulen!==vlen) {throw `Incompatible lengths: ${ulen}!=${vlen}`;}
		let u=this;
		for (let i=0;i<ulen;i++) {u[i]+=v[i];}
		return this;
	}


	add(v) {
		let ulen=this.length,vlen=v.length;
		if (ulen!==vlen) {throw `Incompatible lengths: ${ulen}!=${vlen}`;}
		let u=this,r=new Vector(ulen,false);
		for (let i=0;i<ulen;i++) {r[i]=u[i]+v[i];}
		return r;
	}


	isub(v) {
		// u-=v
		let ulen=this.length,vlen=v.length;
		if (ulen!==vlen) {throw `Incompatible lengths: ${ulen}!=${vlen}`;}
		let u=this;
		for (let i=0;i<ulen;i++) {u[i]-=v[i];}
		return this;
	}


	sub(v) {
		let ulen=this.length,vlen=v.length;
		if (ulen!==vlen) {throw `Incompatible lengths: ${ulen}!=${vlen}`;}
		let u=this,r=new Vector(ulen,false);
		for (let i=0;i<ulen;i++) {r[i]=u[i]-v[i];}
		return r;
	}


	imul(s) {
		// u*=s
		let u=this,len=this.length;
		for (let i=0;i<len;i++) {u[i]*=s;}
		return this;
	}


	mul(v) {
		// dot or scalar product
		let u=this;
		let ulen=this.length,vlen=v.length;
		if (vlen!==undefined) {
			if (ulen!==vlen) {throw `Incompatible lengths: ${ulen}!=${vlen}`;}
			let sum=0;
			for (let i=0;i<ulen;i++) {sum+=u[i]*v[i];}
			return sum;
		}
		let r=new Vector(ulen,false);
		for (let i=0;i<ulen;i++) {r[i]=u[i]*v;}
		return r;
	}


	// ----------------------------------------
	// Geometry


	dist2(v) {
		// (u-v)^2
		let u=this,sum=0;
		let ulen=this.length,vlen=v.length;
		if (ulen!==vlen) {throw `Incompatible lengths: ${ulen}!=${vlen}`;}
		for (let i=0;i<ulen;i++) {let x=u[i]-v[i];sum+=x*x;}
		return sum;
	}


	dist(v) {return Math.sqrt(this.dist2(v));}


	sqr() {
		// u*u
		let u=this,len=this.length,sum=0;
		for (let i=0;i<len;i++) {let x=u[i];sum+=x*x;}
		return sum;
	}


	mag() {return Math.sqrt(this.sqr());}


	normalize() {
		// Normalize the vector.
		let u=this,mag=0;
		let len=this.length;
		for (let i=0;i<len;i++) {
			let x=u[i];
			mag+=x*x;
		}
		if (mag>1e-10) {
			mag=1/Math.sqrt(mag);
			for (let i=0;i<len;i++) {u[i]*=mag;}
		} else {
			this.randomize();
		}
		return this;
	}


	norm() {
		// Return a new normal vector.
		let len=this.length;
		let u=this,r=new Vector(len,false),mag=0;
		for (let i=0;i<len;i++) {
			let x=u[i];
			mag+=x*x;
		}
		if (mag>1e-10) {
			mag=1/Math.sqrt(mag);
			for (let i=0;i<len;i++) {r[i]=u[i]*mag;}
		} else {
			r.randomize();
		}
		return r;
	}


	randomize() {
		let u=this,mag;
		let len=this.length;
		if (!len) {return this;}
		let rnd=Vector.rnd;
		do {
			mag=0;
			for (let i=0;i<len;i++) {
				let x=rnd.getnorm();
				u[i]=x;
				mag+=x*x;
			}
		} while (mag<1e-10);
		mag=1.0/Math.sqrt(mag);
		for (let i=0;i<len;i++) {u[i]*=mag;}
		return this;
	}


	static random(dim) {return (new Vector(dim,false)).randomize();}

}


export class Matrix extends Array {

	static _tmp=[];


	constructor(rows,cols,init=true) {
		// Expected: (dim), (rows,cols), (Matrix), or (array,[rows,cols])
		let val=0;
		if (rows instanceof Matrix) {val=rows;rows=val.rows;cols=val.cols;}
		else if (rows.length!==undefined) {val=rows;rows=cols[0];cols=cols[1];}
		else {cols=cols??rows;}
		super(rows*cols);
		this.rows=rows;
		this.cols=cols;
		if (init) {this.set(val);}
	}


	tostring(prec=3) {
		// Format as
		// [ a b ]
		// [ c d ]
		let cols=this.cols,rows=this.rows;
		let elems=rows*cols,pad=0,s;
		let arr=new Array(elems);
		for (let i=0;i<elems;i++) {
			arr[i]=s=this[i].toFixed(prec);
			let l=s.length;pad=pad>l?pad:l;
		}
		let out="";
		for (let r=0,i=0;r<rows;r++) {
			out+="[ ";
			for (let c=0;c<cols;c++) {out+=arr[i++].padStart(pad," ")+" ";}
			out+="]\n";
		}
		return out;
	}
	toString(prec) {return this.tostring(prec);}


	one() {
		let elem=this;
		let elems=this.length,cols=this.cols+1,c=0;
		for (let i=0;i<elems;i++) {
			let x=0;if (i===c) {x=1;c+=cols;}
			elem[i]=x;
		}
		return this;
	}


	set(v=0) {
		let elem=this;
		let rows=this.rows,cols=this.cols;
		let elems=rows*cols,vlen=v.length;
		if ((typeof v)==="number") {
			for (let i=0;i<elems;i++) {elem[i]=v;}
		} else if (v instanceof Matrix) {
			if (vlen!==elems) {elem.length=vlen;}
			this.rows=v.rows;
			this.cols=v.cols;
			for (let i=0;i<vlen;i++) {elem[i]=v[i];}
		} else if ((typeof v)==="object") {
			if (vlen!==elems) {throw `invalid array dimensions: ${vlen}!=${elems}`;}
			for (let i=0;i<vlen;i++) {elem[i]=v[i];}
		} else {
			throw `Unrecognized matrix type: ${typeof v}`;
		}
		return this;
	}


	copy() {return new Matrix(this);}


	// ----------------------------------------
	// Algebra


	ineg() {
		let elems=this.length;
		let elem=this;
		for (let i=0;i<elems;i++) {elem[i]=-elem[i];}
		return this;
	}


	neg() {return (new Matrix(this)).ineg();}


	iadd(b) {
		let rows=this.rows,cols=this.cols;
		if (rows!==b.rows || cols!==b.cols) {throw `mat-mat dimensions: (${rows},${cols})!=(${b.rows},${b.cols})`;}
		let elems=this.length;
		let aelem=this,belem=b;
		for (let i=0;i<elems;i++) {aelem[i]+=belem[i];}
		return this;
	}


	add(b) {return (new Matrix(this)).iadd(b);}


	isub(b) {
		let rows=this.rows,cols=this.cols;
		if (rows!==b.rows || cols!==b.cols) {throw `mat-mat dimensions: (${rows},${cols})!=(${b.rows},${b.cols})`;}
		let elems=this.length;
		let aelem=this,belem=b;
		for (let i=0;i<elems;i++) {aelem[i]-=belem[i];}
		return this;
	}


	sub(b) {return (new Matrix(this)).isub(b);}


	mul(b) {
		let aelem=this;
		let aelems=this.length,arows=this.rows,acols=this.cols;
		let belems=b.length,bcols=b.cols;
		if (belems===undefined) {
			// scalar
			let m=new Matrix(arows,acols,false);
			for (let i=0;i<aelems;i++) {m[i]=aelem[i]*b;}
			return m;
		} else if (bcols===undefined) {
			// vector
			if (acols!==belems) {throw `mat*vec dimensions: ${acols}!=${belems}`;}
			let v=new Vector(arows,false);
			for (let r=0,i=0;r<arows;r++) {
				let sum=0;
				for (let c=0;c<acols;c++) {sum+=aelem[i++]*b[c];}
				v[r]=sum;
			}
			return v;
		}
		// matrix
		if (acols!==b.rows) {throw `A*B needs cols(A)=rows(B): ${acols}!=${b.rows}`;}
		let m=new Matrix(arows,bcols,false);
		let melems=arows*bcols;belems--;
		let belem=b,melem=m;
		let aidx=0,bidx=0;
		for (let i=0;i<melems;i++) {
			// Multiply row r of A with column c of B.
			let sum=0;
			while (bidx<=belems) {
				sum+=aelem[aidx++]*belem[bidx];
				bidx+=bcols;
			}
			melem[i]=sum;
			bidx-=belems;
			if (bidx===bcols) {bidx=0;}
			else {aidx-=acols;}
		}
		return m;
	}


	imul(b) {
		if (b.length===undefined) {
			let elem=this;
			let elems=this.length;
			for (let i=0;i<elems;i++) {elem[i]*=b;}
		} else {
			this.set(this.mul(b));
		}
		return this;
	}


	invert() {
		// Returns the multiplicative inverse of A.
		let dim=this.rows,cols=this.cols;
		if (dim!==cols) {throw `Can only invert square matrices: ${dim}, ${cols}`;}
		let elem=this;
		let perm=Matrix._tmp;
		if (perm.length<dim) {Matrix._tmp=perm=new Array(dim);}
		for (let i=0;i<dim;i++) {
			// Find a column with an invertible element on row i.
			let row=i*dim,stop=row+dim,swap=-1;
			let max=1e-10,inv=0;
			for (let c=i;c<dim;c++) {
				let x=elem[row+c],a=x<0?-x:x;
				if (max<a) {
					max=a;
					inv=x;
					swap=c;
				}
			}
			if (swap<0) {throw `Unable to find an invertible element.`;}
			// Swap the desired column with i and put the row in reduced echelon form.
			// Since entry (i,i)=1 and (i,i')=1*inv, set (i,i)=inv.
			perm[i]=swap;
			elem[row+swap]=elem[row+i];
			elem[row+i]=1;
			for (let c=row;c<stop;c++) {elem[c]/=inv;}
			// Perform row operations with row i to clear column i for all other rows in A.
			// Entry (j,i') will be 0 in the augmented matrix, and (i,i') will be inv, hence
			// (j,i')=(j,i')-(j,i)*(i,i')=-(j,i)*inv.
			for (let r=0;r<dim;r++) {
				if (r===i) {continue;}
				let dst=r*dim,src=row;
				let mul=elem[dst+swap];
				elem[dst+swap]=elem[dst+i];
				elem[dst+i]=0;
				while (src<stop) {
					elem[dst++]-=elem[src++]*mul;
				}
			}
		}
		// Correct the row order to account for swapping columns.
		for (let r=dim-1;r>=0;r--) {
			let i=r*dim,j=perm[r]*dim,stop=i+dim;
			if (i===j) {continue;}
			while (i<stop) {
				let tmp=elem[i];
				elem[i++]=elem[j];
				elem[j++]=tmp;
			}
		}
		return this;
	}


	inv() {return (new Matrix(this)).invert();}


	// ----------------------------------------
	// Geometry


	det() {
		let dim=this.rows,cols=this.cols,elems=dim*dim;
		if (dim!==cols) {return 0;}
		// Copy the matrix. Use the upper triangular form to compute the determinant.
		let elem=Matrix._tmp;
		if (elem.length<elems) {Matrix._tmp=elem=new Array(elems);}
		for (let i=0;i<elems;i++) {elem[i]=this[i];}
		let det=1;
		for (let i=0;i<dim;i++) {
			// Find a column with an invertible element on row i.
			let j=i+1,row=i*dim,stop=row+dim,swap=-1;
			let max=0,inv=0;
			for (let c=i;c<dim;c++) {
				let x=elem[row+c],a=x<0?-x:x;
				if (max<a) {
					max=a;
					inv=x;
					swap=c;
				}
			}
			det*=swap===i?inv:-inv;
			// We couldn't find an element, so det=0.
			if (swap<0) {break;}
			// Normalize the row.
			elem[row+swap]=elem[row+i];
			for (let c=row+j;c<stop;c++) {elem[c]/=inv;}
			// Row reduce the lower triangle.
			for (let e=j*dim;e<elems;e+=dim) {
				let mul=elem[e+swap];
				elem[e+swap]=elem[e+i];
				let dst=e+j,src=row+j;
				while (src<stop) {
					elem[dst++]-=elem[src++]*mul;
				}
			}
		}
		return det;
	}


	trans() {
		// Transpose.
		let rows=this.rows,cols=this.cols,elems=rows*cols;
		let ret=new Matrix(cols,rows,false);
		for (let i=0;i<elems;i++) {ret[i]=this[(i%rows)*cols+(~~(i/rows))];}
		return ret;
	}


	static fromangles(angs) {
		let dim=0,ang2=(angs.length??1)*2;
		while (dim*(dim-1)<ang2) {dim++;}
		return (new Matrix(dim,dim,false)).one().rotate(angs);
	}


	rotate(angs) {
		// Perform a counter-clockwise, right-hand rotation given n*(n-1)/2 angles. In 3D,
		// angles are expected in XYZ order.
		//
		// Rotation is about a plane, not along an axis. For a 2D space, we may only rotate
		// about the XY plane, thus there is 1 axis of rotation.
		if (angs.length===undefined) {angs=[angs];}
		let dim=this.rows,a=(dim*(dim-1))>>>1;
		if (dim!==this.cols || a!==angs.length) {
			throw `invalid dimensions: ${dim}, ${this.cols}, ${a}, ${angs.length}`;
		}
		let elem=this;
		for (let j=1;j<dim;j++) {
			for (let i=0;i<j;i++) {
				// We have
				// (i,i)=cos   (i,j)=-sin
				// (j,i)=sin   (j,j)=cos
				let ang=angs[--a];
				let cs=Math.cos(ang);
				let sn=Math.sin(ang);
				// For each row r:
				// (r,i)=(r,i)*cos+(r,j)*sin
				// (r,j)=(r,j)*cos-(r,i)*sin
				// (r,c)=(r,c) otherwise
				let i0=i,j0=j;
				for (let r=0;r<dim;r++) {
					let t0=elem[i0],t1=elem[j0];
					elem[i0]=t0*cs+t1*sn;
					elem[j0]=t1*cs-t0*sn;
					i0+=dim;
					j0+=dim;
				}
			}
		}
		return this;
	}

}


export class Transform {

	// mat*point+vec


	constructor(params,init=true) {
		// Accepts: Vector, Matrix, Transform, dim, {ang,dim,mat,scale,vec}
		// Parse what we're given.
		let mat=null,vec=null,dim=NaN;
		let scale=null,ang=null;
		if (params instanceof Transform) {
			mat=params.mat;
			vec=params.vec;
		} else if (params instanceof Matrix) {
			mat=params;
		} else if ((params instanceof Vector) || params.length!==undefined) {
			vec=params;
		} else if ((typeof params)==="number") {
			dim=params;
		} else {
			// Pull attributes from a dict.
			mat=params.mat??null;
			vec=params.vec??null;
			dim=params.dim??NaN;
			scale=params.scale??null;
			ang=params.ang??null;
		}
		// Reconstruct what we're missing.
		if (isNaN(dim)) {
			if (vec) {dim=vec.length;}
			else if (mat) {dim=mat.rows;}
			else if (scale) {dim=scale.length??NaN;}
			if (isNaN(dim)) {throw "no dimension";}
		}
		if (!vec)      {vec=new Vector(dim);}
		else if (init) {vec=new Vector(vec);}
		if (!mat)      {mat=(new Matrix(dim,dim,false)).one();}
		else if (init) {mat=new Matrix(mat);}
		if (vec.length!==dim) {throw `vec dimension: ${vec.length}!=${dim}`;}
		if (mat.rows!==dim || mat.cols!==dim) {throw `mat dimensions: (${mat.rows},${mat.cols})!=${dim}`;}
		this.mat=mat;
		this.vec=vec;
		if (scale!==null) {this.scalemat(scale);}
		if (ang!==null) {this.rotatemat(ang);}
	}


	set(b) {
		if (!(b instanceof Transform)) {b=new Transform(b);}
		this.mat.set(b.mat);
		this.vec.set(b.vec);
		return this;
	}


	apply(b) {
		// (A.apply(B)).apply(P) = A.apply(B.apply(P))
		let amat=this.mat,avec=this.vec;
		let bmat=b.mat,bvec=b.vec??b;
		// This is called a lot, so unroll mat*point+vec.
		// let vec=amat.mul(bvec).iadd(avec);
		let dim=bvec.length;
		let vec=new Vector(dim,false);
		if (dim!==avec.length) {throw `mat*vec dimensions: ${dim}!=${avec.length}`;}
		for (let r=0,i=0;r<dim;r++) {
			let x=0;
			for (let c=0;c<dim;c++) {x+=amat[i++]*bvec[c];}
			vec[r]=x+avec[r];
		}
		if (bmat===undefined) {return vec;}
		return new Transform({mat:amat.mul(bmat),vec:vec},false);
	}


	inv() {
		let inv=this.mat.inv();
		return new Transform({mat:inv,vec:inv.mul(this.vec).ineg()},false);
	}


	reset() {
		this.mat.one();
		this.vec.set(0);
		return this;
	}


	shift(vec,apply=false) {
		if (apply) {vec=this.mat.mul(vec);}
		this.vec.iadd(vec);
		return this;
	}


	scalevec(muls) {
		let vec=this.vec,dim=vec.length;
		if (muls.length===undefined) {muls=(new Array(dim)).fill(muls);}
		if (muls.length!==dim) {throw `Invalid dimensions: ${muls.length}, ${dim}`;}
		for (let i=0;i<dim;i++) {vec[i]*=muls[i];}
		return this;
	}


	scalemat(mul) {
		// Accepts a scalar or dim sized array.
		let mat=this.mat;
		let dim=mul.length,vlen=this.vec.length;
		if (dim===undefined) {
			mat.imul(mul);
		} else if (dim!==vlen) {
			throw `Invalid dimensions: ${dim}, ${vlen}`;
		} else {
			let i=0,s=dim;
			for (let r=0;r<dim;r++) {
				let m=mul[r];
				while (i<s) {mat[i++]*=m;}
				s+=dim;
			}
		}
		return this;
	}


	scale(muls) {
		return this.scalevec(muls).scalemat(muls);
	}


	rotatevec(angs) {
		let rot=Matrix.fromangles(angs);
		this.vec.set(rot.mul(this.vec));
		return this;
	}


	rotatemat(angs) {
		this.mat.rotate(angs);
		return this;
	}


	rotate(angs) {
		return this.rotatevec(angs).rotatemat(angs);
	}

}
